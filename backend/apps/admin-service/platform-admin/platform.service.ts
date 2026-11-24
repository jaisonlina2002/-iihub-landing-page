import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

import { AuditService } from '../../../libs/audit/audit.service';
import { NotificationType } from '../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import {
  DECISION_ACTIONS,
  PLATFORM_MESSAGES,
  TRANSITIONS,
  type DecisionAction,
  type OrgKindParam,
} from './platform.constants';
import { EventOutboxService } from '../../../libs/events/event-outbox.service';
import { SUBJECT_INSTITUTION, SUBJECT_ORG } from '../../../libs/contracts/events';
import type {
  ListOrganisationsQueryDto,
  OrganisationDecisionDto,
} from './dto/platform.dto';

/**
 * Compared against when the email is unknown so a missing admin and a wrong
 * password take the same time. Not a secret.
 */
const DUMMY_HASH = bcrypt.hashSync('unused-platform-password', 10);

export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface ReviewRow {
  kind: OrgKindParam;
  id: string;
  name: string;
  domain: string | null;
  status: string;
  verified: boolean;
  statusReason: string | null;
  createdAt: Date;
}

/** Platform-admin sign-in and the review of organisations and institutes. */
@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly events?: EventOutboxService,
  ) {}

  /** The admin when the credentials are right and the account is active, else null. */
  async validateLogin(email: string, password: string) {
    const admin = await this.prisma.platformAdmin.findUnique({ where: { email } });
    const matches = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
    if (!admin || !matches || admin.status !== 'active') return null;
    return admin;
  }

  async recordLogin(adminId: string, context: RequestContext): Promise<void> {
    await this.prisma.platformAdmin.update({
      where: { id: adminId },
      data: { lastLoginAt: new Date() },
    });
    await this.audit.logAction({
      actorId: adminId,
      actorType: 'admin',
      action: 'login',
      entityType: 'platform_admin',
      entityId: adminId,
      ...context,
    });
  }

  async list(query: ListOrganisationsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const search = query.q ? { contains: query.q, mode: 'insensitive' as const } : undefined;

    const rows: ReviewRow[] = [];

    if (query.kind !== 'institution') {
      const orgs = await this.prisma.organization.findMany({
        where: {
          deletedAt: null,
          ...(query.status ? { status: query.status } : {}),
          ...(search ? { OR: [{ legalName: search }, { domain: search }] } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: page * pageSize,
      });
      rows.push(
        ...orgs.map((o) => ({
          kind: 'organization' as const,
          id: o.id,
          name: o.legalName,
          domain: o.domain,
          status: o.status,
          verified: o.verified,
          statusReason: o.rejectionReason,
          createdAt: o.createdAt,
        })),
      );
    }

    if (query.kind !== 'organization') {
      const institutions = await this.prisma.institution.findMany({
        where: {
          deletedAt: null,
          ...(query.status ? { status: query.status } : {}),
          ...(search ? { OR: [{ name: search }, { domain: search }] } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: page * pageSize,
      });
      rows.push(
        ...institutions.map((i) => ({
          kind: 'institution' as const,
          id: i.institutionId,
          name: i.name,
          domain: i.domain,
          status: i.status,
          verified: i.verified,
          statusReason: i.rejectionReason,
          createdAt: i.createdAt,
        })),
      );
    }

    rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const start = (page - 1) * pageSize;
    return { page, pageSize, items: rows.slice(start, start + pageSize) };
  }

  async decide(
    adminId: string,
    kind: OrgKindParam,
    id: string,
    dto: OrganisationDecisionDto,
    context: RequestContext,
  ) {
    const action: DecisionAction = dto.action;
    if (!DECISION_ACTIONS.includes(action)) {
      throw new BadRequestException('Unknown action');
    }
    const rule = TRANSITIONS[action];
    const reason = dto.reason?.trim() || null;
    if (rule.needsReason && !reason) {
      throw new BadRequestException(PLATFORM_MESSAGES.REASON_REQUIRED);
    }

    const current = await this.currentStatus(kind, id);
    if (current === null) throw new NotFoundException(PLATFORM_MESSAGES.NOT_FOUND);
    if (!rule.from.includes(current as (typeof rule.from)[number])) {
      throw new ConflictException(PLATFORM_MESSAGES.BAD_TRANSITION(action, current));
    }

    await this.prisma.$transaction(async (tx) => {
      // Approve and reinstate clear the reason; reject and suspend keep it.
      const data = { status: rule.to, rejectionReason: rule.needsReason ? reason : null };
      if (kind === 'organization') {
        await tx.organization.update({ where: { id }, data });
        await this.events?.add({ subject: SUBJECT_ORG, payload: { organizationId: id } }, tx);
      } else {
        await tx.institution.update({ where: { institutionId: id }, data });
        await this.events?.add({ subject: SUBJECT_INSTITUTION, payload: { institutionId: id } }, tx);
      }
      await this.audit.logAction(
        {
          actorId: adminId,
          actorType: 'admin',
          action: rule.audit,
          entityType: kind,
          entityId: id,
          oldValue: { status: current },
          newValue: { status: rule.to, action, reason },
          ...context,
        },
        tx,
      );
    });

    // Tell the account about the decision. Approved/rejected are verification
    // results (bell + immediate email); a suspension reaches the owner through
    // the same path as any other status change.
    await this.tellOwner(kind, id, rule.to, reason);
    if (rule.to === 'suspended') await this.tellSuspended(kind, id, reason);
    return { kind, id, status: rule.to, statusReason: rule.needsReason ? reason : null };
  }

  /**
   * The verification result is a critical notification (bell and an immediate email) to the
   * account that registered the organisation. A failure here never undoes the decision.
   */
  private async tellOwner(kind: OrgKindParam, id: string, status: string, reason: string | null): Promise<void> {
    const approved = status === 'approved';
    const rejected = status === 'rejected';
    if (!this.notifications || (!approved && !rejected)) return;
    try {
      const row =
        kind === 'organization'
          ? await this.prisma.organization.findUnique({ where: { id }, select: { createdBy: true, legalName: true } })
          : await this.prisma.institution.findUnique({ where: { institutionId: id }, select: { createdBy: true, name: true } });
      const owner = row?.createdBy;
      if (!owner) return;
      const name = row && 'legalName' in row ? row.legalName : (row as { name: string }).name;
      const type = approved ? NotificationType.VERIFICATION_APPROVED : NotificationType.VERIFICATION_REJECTED;
      await this.notifications.write({
        userId: owner,
        type,
        title: approved ? `${name} is verified` : `${name} was not verified`,
        body: approved ? undefined : (reason ?? undefined),
        entityType: kind,
        entityId: id,
        eventId: this.notifications.eventIdFor(type, kind, id, String(Date.now())),
      });
    } catch {
      // The decision is saved and audited; the heads-up is best effort.
    }
  }

  /**
   * A suspension is not a verification result, but the admin of the account
   * still has to hear about it, with the reason. Same rule as tellOwner: best
   * effort, never undoing the decision, and no actorId because a platform
   * admin is not a `users` row.
   */
  private async tellSuspended(kind: OrgKindParam, id: string, reason: string | null): Promise<void> {
    if (!this.notifications) return;
    try {
      const row =
        kind === 'organization'
          ? await this.prisma.organization.findUnique({ where: { id }, select: { createdBy: true, legalName: true } })
          : await this.prisma.institution.findUnique({ where: { institutionId: id }, select: { createdBy: true, name: true } });
      const owner = row?.createdBy;
      if (!owner) return;
      const name = row && 'legalName' in row ? row.legalName : (row as { name: string }).name;
      const type = 'org_suspended';
      await this.notifications.write({
        userId: owner,
        type,
        title: `${name} was suspended`,
        body: reason ?? undefined,
        entityType: kind,
        entityId: id,
        eventId: this.notifications.eventIdFor(type, kind, id, String(Date.now())),
      });
    } catch {
      // The suspension is saved and audited; the heads-up is best effort.
    }
  }

  private async currentStatus(kind: OrgKindParam, id: string): Promise<string | null> {
    const row =
      kind === 'organization'
        ? await this.prisma.organization.findFirst({
            where: { id, deletedAt: null },
            select: { status: true },
          })
        : await this.prisma.institution.findFirst({
            where: { institutionId: id, deletedAt: null },
            select: { status: true },
          });
    return row ? row.status : null;
  }
}
