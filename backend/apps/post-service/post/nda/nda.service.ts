import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { AuditService } from '../../../../libs/audit/audit.service';
import { decodeCursor, encodeCursor } from '../../../../libs/common/keyset-cursor';
import { Prisma } from '../../../../libs/database/generated/prisma/client';
import { NotificationType } from '../../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../../notification-service/notifications/notifications.service';
import { canViewPublished, isNdaGated, viewerScope } from '../../../feed-service/posts/post-visibility';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { PostAccessService, POST_NOT_FOUND } from '../attachments/post-access.service';
import {
  maySignNda,
  NDA_DECISION_FROM,
  NDA_DECISION_TO,
  NDA_ERRORS,
  NDA_INBOX_LIMIT_DEFAULT,
  NDA_INBOX_LIMIT_MAX,
  NDA_OWNER_NOTIFY_MAX,
  ndaUnlocks,
  normalizeSignature,
  type NdaStatus,
} from './nda.policy';

export type NdaDecision = 'approve' | 'revoke';

/**
 * What the viewer's NDA state is for one post. `owner` means they manage the
 * post (author or page admin) and never needs a signing; the rest is the row
 * status, with `none` when there is no row.
 */
export type NdaState = 'none' | 'pending' | 'revoked' | 'approved' | 'owner';

const DECISION_AUDIT = {
  approve: 'nda_approve',
  revoke: 'nda_revoke',
} as const;
const DECISION_TITLE: Record<NdaDecision, string> = {
  approve: 'Your NDA was approved — the protected project is unlocked',
  revoke: 'Your access to a protected project was withdrawn',
};

export interface NdaInboxItem {
  id: string;
  status: NdaStatus;
  signature: string;
  createdAt: Date;
  decidedAt: Date | null;
  post: { id: string; title: string | null };
  /** Public identity only: the name and handle a reader already sees on the feed. */
  signer: { id: string; displayName: string; username: string | null; avatarUrl: string | null };
}

interface GatedPost {
  id: string;
  postType: string;
  accountType: string;
  accountId: string;
}

/**
 * NDA gating (project plan objective #5):
 *
 *   reader   POST /api/feed/:postId/nda     sign (email-verified users only)
 *   owner    GET  /api/nda/requests         inbox, keyset-paged
 *            POST /api/nda/requests/:id/approve | revoke
 *
 * Feed reads ask `state()` before they serve a gated post's body or files;
 * only an approved row (or managing the post) unlocks them. Every state
 * change writes an audit row and notifies the other side; a notification
 * failure never fails the action.
 */
@Injectable()
export class NdaService {
  private readonly logger = new Logger(NdaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PostAccessService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ---------------------------------------------------------------- reader

  /** The viewer's state for one post: never throws, `none` for an ungated post. */
  async state(viewerId: string, post: GatedPost & { details: unknown }): Promise<NdaState> {
    if (!isNdaGated(post.postType, post.details)) return 'none';
    if (await this.access.canManage(viewerId, post)) return 'owner';
    const row = await this.prisma.ndaAgreement.findUnique({
      where: { postId_signerId: { postId: post.id, signerId: viewerId } },
      select: { status: true },
    });
    return (row?.status as NdaState | undefined) ?? 'none';
  }

  /**
   * The same for a feed page, in one agreement query plus a manager check
   * only for rows with no row of the viewer's own. Gated posts are rare, so
   * the per-row manager check stays off the common path.
   */
  async statesFor(
    viewerId: string,
    rows: Array<{ id: string; postType: string; accountType: string; accountId: string; authorId: string; details: unknown }>,
  ): Promise<Map<string, NdaState>> {
    const out = new Map<string, NdaState>();
    const gated = rows.filter((row) => isNdaGated(row.postType, row.details));
    if (gated.length === 0) return out;

    const mine = await this.prisma.ndaAgreement.findMany({
      where: { postId: { in: gated.map((r) => r.id) }, signerId: viewerId },
      select: { postId: true, status: true },
    });
    const byPost = new Map(mine.map((row) => [row.postId, row.status as NdaStatus]));

    for (const row of gated) {
      const status = byPost.get(row.id);
      if (status) {
        out.set(row.id, status);
        continue;
      }
      // The author is a manager too, but `mine` already says so on the card;
      // resolve the rest through the one ownership rule.
      if (row.authorId === viewerId) {
        out.set(row.id, 'owner');
        continue;
      }
      out.set(row.id, (await this.access.canManage(viewerId, row)) ? 'owner' : 'none');
    }
    return out;
  }

  /** Whether a gated post's body and files may be served to this viewer now. */
  async unlocks(viewerId: string, post: GatedPost & { details: unknown }): Promise<boolean> {
    if (!isNdaGated(post.postType, post.details)) return true;
    if (await this.access.canManage(viewerId, post)) return true;
    const row = await this.prisma.ndaAgreement.findUnique({
      where: { postId_signerId: { postId: post.id, signerId: viewerId } },
      select: { status: true },
    });
    return ndaUnlocks(row?.status);
  }

  async sign(viewerId: string, postId: string, rawSignature: string, sessionId?: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: {
        id: true,
        postType: true,
        accountType: true,
        accountId: true,
        authorId: true,
        status: true,
        details: true,
        audience: true,
        deletedAt: true,
      },
    });
    // A draft, a deleted post, an institution-only post this viewer may not
    // read and no post at all answer the same (404), so post ids cannot be
    // probed - the same rule and text as the feed's detail route.
    if (!post || !canViewPublished(await viewerScope(this.prisma, viewerId), post)) {
      throw new NotFoundException(POST_NOT_FOUND);
    }
    if (!isNdaGated(post.postType, post.details)) throw new ConflictException(NDA_ERRORS.NOT_GATED);
    if (await this.access.canManage(viewerId, post)) throw new ConflictException(NDA_ERRORS.OWN_POST);

    const signature = normalizeSignature(rawSignature);
    if (!signature) throw new BadRequestException(NDA_ERRORS.SIGNATURE_REQUIRED);

    const signer = await this.prisma.user.findUnique({
      where: { id: viewerId },
      select: { emailVerified: true, accountState: true, deletedAt: true },
    });
    if (!signer || !maySignNda(signer)) throw new ForbiddenException(NDA_ERRORS.EMAIL_UNVERIFIED);

    const existing = await this.prisma.ndaAgreement.findUnique({
      where: { postId_signerId: { postId, signerId: viewerId } },
    });
    // Signing again while pending or approved changes nothing (idempotent).
    if (existing && (existing.status === 'pending' || existing.status === 'approved')) {
      return { state: existing.status as NdaState, gated: true };
    }

    const now = new Date();
    let row;
    if (existing) {
      // Back to pending only from the state we read, so two clicks cannot both win.
      const { count } = await this.prisma.ndaAgreement.updateMany({
        where: { id: existing.id, status: existing.status },
        data: { status: 'pending', signature, decidedAt: null, decidedBy: null, updatedAt: now },
      });
      row = await this.prisma.ndaAgreement.findUniqueOrThrow({ where: { id: existing.id } });
      if (count === 0) return { state: row.status as NdaState, gated: true };
    } else {
      try {
        row = await this.prisma.ndaAgreement.create({
          data: {
            postId,
            ownerAccountType: post.accountType,
            ownerAccountId: post.accountId,
            signerId: viewerId,
            signature,
          },
        });
      } catch (error) {
        // Two signings at once: the unique (post, signer) lets one in.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          row = await this.prisma.ndaAgreement.findUniqueOrThrow({
            where: { postId_signerId: { postId, signerId: viewerId } },
          });
          return { state: row.status as NdaState, gated: true };
        }
        throw error;
      }
    }

    await this.audit?.logAction({
      actorId: viewerId,
      actorType: 'user',
      action: 'nda_sign',
      entityType: 'nda_agreement',
      entityId: row.id,
      sessionId,
      newValue: { postId, status: 'pending' },
    });
    await this.notifyOwners(post, viewerId, row.id, row.updatedAt);
    return { state: 'pending' as NdaState, gated: true };
  }

  // ----------------------------------------------------------------- owner

  /** Signings for every account the caller manages, newest first, keyset-paged. */
  async inbox(viewerId: string, query: { status?: NdaStatus; limit?: number; cursor?: string }) {
    const accounts = await this.access.managedAccounts(viewerId);
    if (accounts.length === 0) return { requests: [] as NdaInboxItem[], nextCursor: null };

    const limit = Math.min(Math.max(query.limit ?? NDA_INBOX_LIMIT_DEFAULT, 1), NDA_INBOX_LIMIT_MAX);
    const status = query.status ?? 'pending';
    const after = query.cursor ? decodeCursor(query.cursor) : null;

    // Each (owner account, status) pair is one range of
    // nda_agreements_owner_inbox_idx; an admin has a handful at most.
    const where: Prisma.NdaAgreementWhereInput = {
      AND: [
        { OR: accounts.map((a) => ({ ownerAccountType: a.accountType, ownerAccountId: a.accountId })) },
        { status },
        ...(after ? [{ OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] }] : []),
      ],
    };
    const rows = await this.prisma.ndaAgreement.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        status: true,
        signature: true,
        createdAt: true,
        decidedAt: true,
        post: { select: { id: true, title: true } },
        signer: { select: { id: true, fullName: true, username: true, avatarUrl: true } },
      },
    });

    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      requests: page.map(
        (r): NdaInboxItem => ({
          id: r.id,
          status: r.status as NdaStatus,
          signature: r.signature,
          createdAt: r.createdAt,
          decidedAt: r.decidedAt,
          post: r.post,
          signer: {
            id: r.signer.id,
            displayName: r.signer.fullName,
            username: r.signer.username ?? null,
            avatarUrl: r.signer.avatarUrl ?? null,
          },
        }),
      ),
      nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  async decide(viewerId: string, agreementId: string, decision: NdaDecision, sessionId?: string) {
    const row = await this.prisma.ndaAgreement.findUnique({
      where: { id: agreementId },
      select: {
        id: true,
        status: true,
        signerId: true,
        post: { select: { id: true, accountType: true, accountId: true, title: true } },
      },
    });
    // Not yours and not there answer the same, so agreement ids cannot be probed.
    if (!row || !(await this.access.canManage(viewerId, row.post))) {
      throw new NotFoundException(NDA_ERRORS.AGREEMENT_NOT_FOUND);
    }

    const to = NDA_DECISION_TO[decision];
    const now = new Date();
    const { count } = await this.prisma.ndaAgreement.updateMany({
      where: { id: row.id, status: { in: NDA_DECISION_FROM[decision] } },
      data: { status: to, decidedAt: now, decidedBy: viewerId, updatedAt: now },
    });
    if (count === 0) {
      const current = await this.prisma.ndaAgreement.findUniqueOrThrow({ where: { id: row.id } });
      // Pressing the same button twice is not an error.
      if (current.status === to) return { state: to as NdaState };
      throw new ConflictException(NDA_ERRORS.ALREADY_DECIDED);
    }

    await this.audit?.logAction({
      actorId: viewerId,
      actorType: 'user',
      action: DECISION_AUDIT[decision],
      entityType: 'nda_agreement',
      entityId: row.id,
      sessionId,
      oldValue: { status: row.status },
      newValue: { status: to },
    });
    await this.notify({
      userId: row.signerId,
      type: NotificationType.NDA_DECIDED,
      title: DECISION_TITLE[decision],
      body: row.post.title ?? undefined,
      actorId: viewerId,
      entityType: 'post',
      entityId: row.post.id,
      eventKey: ['nda_decided', row.id, to, now.toISOString()],
    });

    const fresh = await this.prisma.ndaAgreement.findUniqueOrThrow({ where: { id: row.id } });
    return { state: fresh.status as NdaState };
  }

  // --------------------------------------------------------------- helpers

  /** The people who decide: the individual, or up to NDA_OWNER_NOTIFY_MAX page admins. */
  private async ownerRecipients(post: { accountType: string; accountId: string }): Promise<string[]> {
    if (post.accountType === 'individual') return [post.accountId];
    if (post.accountType === 'organization') {
      const rows = await this.prisma.orgMember.findMany({
        where: { orgId: post.accountId, role: 'admin', status: 'active' },
        select: { userId: true },
        take: NDA_OWNER_NOTIFY_MAX,
      });
      return rows.map((r) => r.userId);
    }
    if (post.accountType === 'institution') {
      const rows = await this.prisma.institutionMember.findMany({
        where: { institutionId: post.accountId, role: 'admin', status: 'active' },
        select: { userId: true },
        take: NDA_OWNER_NOTIFY_MAX,
      });
      return rows.map((r) => r.userId);
    }
    return [];
  }

  private async notifyOwners(post: GatedPost, signerId: string, agreementId: string, cycle: Date) {
    let recipients: string[];
    try {
      recipients = await this.ownerRecipients(post);
    } catch (error) {
      this.logger.warn(`notification.nda.failed agreement=${agreementId} reason=${(error as Error).message.slice(0, 80)}`);
      return;
    }
    for (const userId of recipients) {
      if (userId === signerId) continue;
      await this.notify({
        userId,
        type: NotificationType.NDA_REQUEST,
        title: 'Someone signed an NDA on your protected project',
        body: undefined,
        actorId: signerId,
        entityType: 'post',
        entityId: post.id,
        // One notification per signing cycle: a re-sign after a revoke notifies again.
        eventKey: ['nda_sign', agreementId, cycle.toISOString(), userId],
      });
    }
  }

  private async notify(input: {
    userId: string;
    type: string;
    title: string;
    body?: string;
    actorId: string;
    entityType: string;
    entityId: string;
    eventKey: string[];
  }) {
    if (!this.notifications) return;
    const { eventKey, ...rest } = input;
    try {
      await this.notifications.write({ ...rest, eventId: this.notifications.eventIdFor(...eventKey) });
    } catch (error) {
      // The signing or decision is saved; a notification problem must not fail it.
      this.logger.warn(`notification.nda.failed type=${input.type} reason=${(error as Error).message.slice(0, 80)}`);
    }
  }
}
