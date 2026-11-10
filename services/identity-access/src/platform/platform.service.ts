import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  DECISION_ACTIONS,
  PLATFORM_MESSAGES,
  TRANSITIONS,
  type DecisionAction,
  type OrgKindParam,
} from './platform.constants';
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
    private readonly notifications: NotificationsService,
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
      } else {
        await tx.institution.update({ where: { institutionId: id }, data });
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

    // Notify the org/institution's admin of the decision (one admin per account).
    const membership = kind === 'organization'
      ? await this.prisma.orgMember.findFirst({
          where: { orgId: id, status: 'active', role: 'admin' },
          select: { userId: true },
        })
      : await this.prisma.institutionMember.findFirst({
          where: { institutionId: id, status: 'active', role: 'admin' },
          select: { userId: true },
        });
    if (membership) {
      const type =
        rule.to === 'approved'
          ? 'org_approved'
          : rule.to === 'rejected'
            ? 'org_rejected'
            : rule.to === 'suspended'
              ? 'org_suspended'
              : 'org_reinstated';
      // No actorId: the decision is the platform's, and a platform admin is a
      // platform_admins row, not a users row - notifications.actor_id points
      // at users, so passing adminId made every decision answer 500 after the
      // status had already changed. The audit row above names the admin.
      await this.notifications.create({
        recipientId: membership.userId,
        type,
      });
    }

    return { kind, id, status: rule.to, statusReason: rule.needsReason ? reason : null };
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
