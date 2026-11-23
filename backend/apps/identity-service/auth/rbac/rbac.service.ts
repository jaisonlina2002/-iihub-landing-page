import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import type { AccountContext } from './rbac.types';

/**
 * The database side of M2-4-02: every permission decision reads fresh rows
 * here instead of trusting claims in a token. Queries are keyed by the
 * session's user id only - no identifier from the request ever selects which
 * organisation or institution is being acted on.
 */
@Injectable()
export class RbacService {
  constructor(private readonly prisma: PrismaService) {}

  async loadAccount(userId: string): Promise<AccountContext | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { accountType: true, accountState: true, deletedAt: true },
    });
    if (!user || user.deletedAt) return null;
    return {
      accountType: user.accountType as AccountContext['accountType'],
      accountState: user.accountState,
    };
  }

  /**
   * The organisation this user administrates, if any. The schema allows at
   * most one active membership per user per organisation and role is admin
   * only, so an active row means "the one admin".
   */
  async findActiveOrgAdmin(userId: string): Promise<{ orgId: string } | null> {
    const membership = await this.prisma.orgMember.findFirst({
      where: { userId, status: 'active', role: 'admin' },
      select: { orgId: true },
    });
    return membership ? { orgId: membership.orgId } : null;
  }

  async findActiveInstitutionAdmin(
    userId: string,
  ): Promise<{ institutionId: string } | null> {
    const membership = await this.prisma.institutionMember.findFirst({
      where: { userId, status: 'active', role: 'admin' },
      select: { institutionId: true },
    });
    return membership ? { institutionId: membership.institutionId } : null;
  }

  /**
   * The organisation this user belongs to, whatever their role. Reading the
   * account's own posts is membership, not administration: when roles arrive
   * (Owner/Admin/Member) a member still reads their organisation's feed, so
   * this deliberately does not filter on `role`. Posting rights keep using
   * findActiveOrgAdmin until the product says otherwise.
   */
  async findActiveOrgMembership(userId: string): Promise<{ orgId: string } | null> {
    const membership = await this.prisma.orgMember.findFirst({
      where: { userId, status: 'active' },
      select: { orgId: true },
    });
    return membership ? { orgId: membership.orgId } : null;
  }

  /** The institution this user belongs to, whatever their role (see above). */
  async findActiveInstitutionMembership(
    userId: string,
  ): Promise<{ institutionId: string } | null> {
    const membership = await this.prisma.institutionMember.findFirst({
      where: { userId, status: 'active' },
      select: { institutionId: true },
    });
    return membership ? { institutionId: membership.institutionId } : null;
  }
}
