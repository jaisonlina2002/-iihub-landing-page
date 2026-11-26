import { Injectable, Logger, Optional } from '@nestjs/common';

import { AuditService } from '../../../libs/audit/audit.service';
import { SUBJECT_USER } from '../../../libs/contracts/events';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { EventOutboxService } from '../../../libs/events/event-outbox.service';
import { testEmailDomains } from '../auth/registration/org-registration.constants';
import { EmailDomainListService } from './email-domain-list.service';
import { isWorkDomain, normaliseDomain } from './email-domains';

/** Why a person's tick was (re)checked; recorded with any change. */
export type BadgeCheckReason =
  | 'email_verified'
  | 'google_sign_in'
  | 'email_removed'
  | 'primary_changed'
  | 'email_changed'
  | 'list_changed'
  | 'backfill';

export interface BadgeResult {
  verified: boolean;
  changed: boolean;
  domain: string | null;
}

/** Verified emails read per person; nobody needs more than a handful. */
const EMAILS_PER_PERSON = 20;
/** People re-checked per batch by the reconcile job. */
export const RECONCILE_BATCH = 500;

/**
 * The verified work-email tick (users.verification_badge, shown as
 * `verified`). One rule decides it, here and nowhere else: a person has the
 * tick when at least one email they have PROVED they own (sign-up code, a
 * Settings code, or Google with email_verified) is on a work domain - not a
 * free mailbox provider, not a disposable inbox (email-domains.ts). The
 * primary email is preferred when several qualify.
 *
 * The tick is a display mark only: it grants no credit, post type or right.
 * A client can never set it; it is recomputed from the stored emails, and
 * every grant or loss is written to the audit log by the system.
 */
@Injectable()
export class DomainVerificationService {
  private readonly logger = new Logger(DomainVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly domains: EmailDomainListService,
    private readonly audit: AuditService,
    @Optional() private readonly events?: EventOutboxService,
  ) {}

  /** Recomputes one person's tick. Idempotent: a second call changes nothing. */
  async evaluate(userId: string, reason: BadgeCheckReason): Promise<BadgeResult> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        verificationBadge: true,
        verifiedDomain: true,
        verifiedEmailId: true,
        domainVerifiedAt: true,
        deletedAt: true,
      },
    });
    if (!user) return { verified: false, changed: false, domain: null };

    const list = await this.domains.list();
    const emails = user.deletedAt
      ? []
      : await this.prisma.userEmail.findMany({
          where: { userId, isVerified: true },
          orderBy: [{ isPrimary: 'desc' }, { verifiedAt: 'asc' }, { id: 'asc' }],
          take: EMAILS_PER_PERSON,
          select: { id: true, domain: true, verificationMethod: true },
        });
    const winner = emails.find((e) => isWorkDomain(e.domain, list)) ?? null;

    const next = winner
      ? { verified: true, domain: normaliseDomain(winner.domain), emailId: winner.id }
      : { verified: false, domain: null, emailId: null };
    const same =
      user.verificationBadge === next.verified &&
      user.verifiedDomain === next.domain &&
      user.verifiedEmailId === next.emailId;
    if (same) return { verified: next.verified, changed: false, domain: next.domain };

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          verificationBadge: next.verified,
          verifiedDomain: next.domain,
          verifiedEmailId: next.emailId,
          // Kept while the tick stays on the same domain; set when it is first earned.
          domainVerifiedAt: next.verified
            ? user.verificationBadge && user.verifiedDomain === next.domain && user.domainVerifiedAt
              ? user.domainVerifiedAt
              : new Date()
            : null,
        },
      });
      // Only the tick's gain or loss is audited; a switch between two proved
      // work emails keeps the tick and is recorded with the email change itself.
      if (user.verificationBadge !== next.verified) {
        await this.audit.logAction(
          {
            actorType: 'system',
            action: next.verified ? 'verified_badge_granted' : 'verified_badge_revoked',
            entityType: 'user',
            entityId: userId,
            oldValue: { verified: user.verificationBadge, domain: user.verifiedDomain },
            newValue: {
              verified: next.verified,
              domain: next.domain,
              emailId: next.emailId,
              method: winner?.verificationMethod ?? null,
              reason,
            },
          },
          tx,
        );
      }
      // Search and the feed read the tick: the person's documents are refreshed.
      await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, tx);
    });
    return { verified: next.verified, changed: true, domain: next.domain };
  }

  /**
   * Re-checks everyone whose tick may be wrong, in keyset batches:
   *   - tick holders whose domain is now on the free/disposable list, or whose
   *     qualifying email is gone or no longer verified;
   *   - people without the tick who have a verified email on a domain that is
   *     not on the list.
   * Run at release (the backfill: nobody has the tick yet, so it grants every
   * qualifying person) and whenever the list changes. Idempotent.
   */
  async reconcile(reason: 'list_changed' | 'backfill'): Promise<{ granted: number; revoked: number; checked: number }> {
    const totals = { granted: 0, revoked: 0, checked: 0 };
    const tests = testEmailDomains();

    let after = '00000000-0000-0000-0000-000000000000';
    for (;;) {
      const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT u.user_id AS id FROM users u
         WHERE u.verification_badge AND u.user_id > ${after}::uuid
           AND (u.verified_email_id IS NULL
                OR NOT EXISTS (SELECT 1 FROM user_emails e
                                WHERE e.id = u.verified_email_id AND e.is_verified)
                OR EXISTS (SELECT 1 FROM free_email_domains f
                            WHERE u.verified_domain = f.domain
                               OR u.verified_domain LIKE '%.' || f.domain))
         ORDER BY u.user_id
         LIMIT ${RECONCILE_BATCH}`);
      await this.checkAll(rows, reason, totals);
      if (rows.length < RECONCILE_BATCH) break;
      after = rows[rows.length - 1].id;
    }

    after = '00000000-0000-0000-0000-000000000000';
    for (;;) {
      const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT DISTINCT e.user_id AS id FROM user_emails e
          JOIN users u ON u.user_id = e.user_id
         WHERE e.is_verified AND NOT u.verification_badge AND u.deleted_at IS NULL
           AND e.user_id > ${after}::uuid
           AND (e.domain = ANY(${tests}::text[])
                OR NOT EXISTS (SELECT 1 FROM free_email_domains f
                                WHERE e.domain = f.domain OR e.domain LIKE '%.' || f.domain))
         ORDER BY e.user_id
         LIMIT ${RECONCILE_BATCH}`);
      await this.checkAll(rows, reason, totals);
      if (rows.length < RECONCILE_BATCH) break;
      after = rows[rows.length - 1].id;
    }

    this.logger.log(
      `badge.reconcile reason=${reason} checked=${totals.checked} granted=${totals.granted} revoked=${totals.revoked}`,
    );
    return totals;
  }

  private async checkAll(
    rows: { id: string }[],
    reason: 'list_changed' | 'backfill',
    totals: { granted: number; revoked: number; checked: number },
  ): Promise<void> {
    for (const { id } of rows) {
      const result = await this.evaluate(id, reason);
      totals.checked += 1;
      if (result.changed && result.verified) totals.granted += 1;
      if (result.changed && !result.verified) totals.revoked += 1;
    }
  }
}
