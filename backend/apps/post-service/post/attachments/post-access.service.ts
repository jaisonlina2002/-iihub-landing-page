import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { RbacService } from '../../../identity-service/auth/rbac/rbac.service';
import type { AccountContext } from '../../../identity-service/auth/rbac/rbac.types';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';

export const POST_NOT_FOUND = 'Post not found.';

export interface ManageablePost {
  id: string;
  accountType: string;
  accountId: string;
}

/**
 * Who may manage a post's attachments: the account that owns the post,
 * resolved from the session on the server (PST-01: "the account comes from
 * the session, never from a request body").
 *
 *   individual    the user whose account it is
 *   organization  an ACTIVE organisation account that is an active admin of
 *                 THAT organisation, which is not deleted
 *   institution   the same, for institutions
 *
 * The organisation/institution rule matches RbacGuard (M2-4-02): the user's
 * account_type must match and their account must be active (TC_AUTH_004 - no
 * organisation actions while pending approval). A deleted user gets nothing.
 * Everything else is denied.
 */
@Injectable()
export class PostAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rbac: RbacService,
  ) {}

  /**
   * The post, when the caller may manage it. A post that does not exist, is
   * deleted, or belongs to someone else gets the same 404, so post ids cannot
   * be probed.
   */
  async findManageablePost(userId: string, postId: string): Promise<ManageablePost> {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: { id: true, accountType: true, accountId: true },
    });
    if (!post) throw new NotFoundException(POST_NOT_FOUND);

    // Fresh from the database, like RbacGuard; null for a deleted user.
    const account = await this.rbac.loadAccount(userId);
    if (!account || !(await this.ownsAccount(userId, account, post))) {
      throw new NotFoundException(POST_NOT_FOUND);
    }
    return post;
  }

  /**
   * The post, when the caller may delete it: the account that owns it (the
   * author for an individual post, an admin of the organisation or institution
   * account behind it). A post that does not exist or is already deleted is a
   * 404; a post that belongs to someone else is a 403, so the owner of a post
   * is told the difference between "not yours" and "not there".
   */
  async findDeletablePost(userId: string, postId: string): Promise<ManageablePost> {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: { id: true, accountType: true, accountId: true },
    });
    if (!post) throw new NotFoundException(POST_NOT_FOUND);

    const account = await this.rbac.loadAccount(userId);
    if (!account || !(await this.ownsAccount(userId, account, post))) {
      throw new ForbiddenException('You can delete only your own post.');
    }
    return post;
  }

  /**
   * Whether the caller manages this post (same rule as findManageablePost),
   * as a yes/no for callers that branch rather than refuse.
   */
  async canManage(userId: string, post: ManageablePost): Promise<boolean> {
    const account = await this.rbac.loadAccount(userId);
    return account !== null && (await this.ownsAccount(userId, account, post));
  }

  /**
   * Every posting account the caller manages: themselves for an individual,
   * otherwise each active organisation or institution they administer (one
   * user may administer several). Bounded by membership rows, which are few.
   */
  async managedAccounts(userId: string): Promise<Array<{ accountType: string; accountId: string }>> {
    const account = await this.rbac.loadAccount(userId);
    if (!account) return [];
    // Same as ownsAccount: an individual always manages their own posts; a
    // page admin only while their account is active.
    if (account.accountType === 'individual') return [{ accountType: 'individual', accountId: userId }];
    if (account.accountState !== 'active') return [];
    switch (account.accountType) {
      case 'organization': {
        const rows = await this.prisma.orgMember.findMany({
          where: { userId, role: 'admin', status: 'active', org: { deletedAt: null } },
          select: { orgId: true },
          take: 50,
        });
        return rows.map((r) => ({ accountType: 'organization', accountId: r.orgId }));
      }
      case 'institution': {
        const rows = await this.prisma.institutionMember.findMany({
          where: { userId, role: 'admin', status: 'active', institution: { deletedAt: null } },
          select: { institutionId: true },
          take: 50,
        });
        return rows.map((r) => ({ accountType: 'institution', accountId: r.institutionId }));
      }
      default:
        return [];
    }
  }

  private async ownsAccount(
    userId: string,
    account: AccountContext,
    post: ManageablePost,
  ): Promise<boolean> {
    switch (post.accountType) {
      case 'individual':
        return post.accountId === userId;
      case 'organization':
        return (
          account.accountType === 'organization' &&
          account.accountState === 'active' &&
          // Asked for THIS organisation: one user may administer several, so
          // "which organisation does this user administer?" is not enough.
          (await this.prisma.orgMember.count({
            where: {
              userId,
              orgId: post.accountId,
              role: 'admin',
              status: 'active',
              org: { deletedAt: null },
            },
          })) > 0
        );
      case 'institution':
        return (
          account.accountType === 'institution' &&
          account.accountState === 'active' &&
          (await this.prisma.institutionMember.count({
            where: {
              userId,
              institutionId: post.accountId,
              role: 'admin',
              status: 'active',
              institution: { deletedAt: null },
            },
          })) > 0
        );
      default:
        return false;
    }
  }
}
