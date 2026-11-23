import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { AuditService } from '../../../libs/audit/audit.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { decodeCursor, encodeCursor } from '../../../libs/common/keyset-cursor';
import { MAX_PAGE, type Page } from './relationships.service';

/** A person following an organisation (Sprint 6). No accept step. */
@Injectable()
export class OrgFollowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async follow(userId: string, orgId: string) {
    await this.assertIndividual(userId);
    const org = await this.prisma.organization.findFirst({
      where: { id: orgId, deletedAt: null, status: 'approved' },
      select: { id: true },
    });
    if (!org) throw new NotFoundException('Organisation not found');

    const created = await this.prisma.$transaction(async (tx) => {
      // Idempotent: following twice is not an error and writes nothing twice.
      const result = await tx.orgFollow.createMany({ data: [{ userId, orgId }], skipDuplicates: true });
      if (result.count > 0) {
        await this.audit.logAction(
          { actorId: userId, actorType: 'user', action: 'org_follow', entityType: 'organization', entityId: orgId },
          tx,
        );
      }
      return result.count > 0;
    });
    return { following: true, changed: created };
  }

  /** Whether the caller follows the page, and whether they may (only individual accounts follow). */
  async isFollowing(userId: string, orgId: string) {
    const [row, user] = await Promise.all([
      this.prisma.orgFollow.findUnique({ where: { userId_orgId: { userId, orgId } }, select: { id: true } }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { accountType: true } }),
    ]);
    return { following: row !== null, canFollow: user?.accountType === 'individual' };
  }

  async unfollow(userId: string, orgId: string) {
    const changed = await this.prisma.$transaction(async (tx) => {
      const result = await tx.orgFollow.deleteMany({ where: { userId, orgId } });
      if (result.count > 0) {
        await this.audit.logAction(
          { actorId: userId, actorType: 'user', action: 'org_unfollow', entityType: 'organization', entityId: orgId },
          tx,
        );
      }
      return result.count > 0;
    });
    return { following: false, changed };
  }

  /** The organisations the caller follows, newest first (keyset paged). */
  async following(
    userId: string,
    cursor?: string,
    limit = 20,
  ): Promise<Page<{ id: string; since: Date; org: { id: string; name: string; slug: string | null; logoUrl: string | null; tagline: string | null } }>> {
    const take = Math.min(Math.max(limit, 1), MAX_PAGE);
    const after = cursor ? decodeCursor(cursor) : null;
    const rows = await this.prisma.orgFollow.findMany({
      where: {
        userId,
        org: { deletedAt: null },
        ...(after
          ? { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      include: { org: { select: { id: true, legalName: true, slug: true, logoUrl: true, tagline: true } } },
    });
    const items = rows.slice(0, take);
    const last = items[items.length - 1];
    return {
      nextCursor: rows.length > take && last ? encodeCursor(last.createdAt, last.id) : null,
      items: items.map((r) => ({
        id: r.id,
        since: r.createdAt,
        org: { id: r.org.id, name: r.org.legalName, slug: r.org.slug, logoUrl: r.org.logoUrl, tagline: r.org.tagline },
      })),
    };
  }

  /** Organisation accounts do not follow other organisations. */
  private async assertIndividual(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { accountType: true } });
    if (user?.accountType !== 'individual') {
      throw new ForbiddenException('Only individual accounts can follow organisations');
    }
  }
}
