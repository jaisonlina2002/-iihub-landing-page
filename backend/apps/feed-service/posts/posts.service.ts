import { ForbiddenException, Injectable, Logger } from '@nestjs/common';

import { FORBIDDEN_MESSAGE } from '../../identity-service/auth/rbac/rbac.constants';
import { RbacService } from '../../identity-service/auth/rbac/rbac.service';
import type { AccountType } from '../../identity-service/auth/rbac/rbac.types';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { POST_DOMAINS, POST_TYPES } from './post-types.constants';

/**
 * M2-5-PST-02: one reliable contract for the post catalog and for whether the
 * signed-in account may publish.
 *
 * The catalog is pure configuration - no query, no session - so a visitor or a
 * zero-credit account can always see what the platform accepts. The check
 * is per account and reads only rows the session resolved, so one account can
 * never learn or spend another's balance.
 */

/**
 * What a publish costs, in credits. Fixed by the database rather than tuned
 * here: the posts_post_type ledger check in migration 20261026100000 allows
 * reason 'publish' only with amount -1, so every publish debits exactly one.
 */
export const PUBLISH_COST = 1;

/** Most ledger rows one wallet request may return. */
const HISTORY_MAX = 50;

/** Why the account cannot publish. Null when it can. */
export type CheckReason = 'INSUFFICIENT_CREDITS' | null;

export interface creditCheck {
  accountType: AccountType;
  balance: number;
  canPublish: boolean;
  reason: CheckReason;
}

@Injectable()
export class PostsService {
  private readonly logger = new Logger(PostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rbac: RbacService,
  ) {}

  /** The configured catalog. Read from constants, so it never varies by caller. */
  catalog() {
    return { types: POST_TYPES, domains: POST_DOMAINS };
  }

  /**
   * The signed-in account's balance and whether it may publish. Callers pass
   * the session's user id and the account type RbacGuard read fresh from the
   * row - never an identifier from the request.
   */
  async creditCheck(
    userId: string,
    accountType: AccountType,
  ): Promise<creditCheck> {
    const accountId = await this.resolveAccountId(userId, accountType);
    const balance = await this.balanceOf(accountType, accountId);
    const canPublish = balance >= PUBLISH_COST;

    return {
      accountType,
      balance,
      canPublish,
      reason: canPublish ? null : 'INSUFFICIENT_CREDITS',
    };
  }

  /**
   * The signed-in account's wallet: balance plus its ledger, newest first.
   * Read-only, and keyed the same way as the credit check - the account comes
   * from the session, never from the request. createdBy is not returned.
   */
  async creditHistory(
    userId: string,
    accountType: AccountType,
    options: { limit?: number; offset?: number } = {},
  ) {
    const accountId = await this.resolveAccountId(userId, accountType);
    const where = { accountType, accountId };
    const take = Math.min(Math.max(options.limit ?? 20, 1), HISTORY_MAX);
    const skip = Math.max(options.offset ?? 0, 0);

    const [rows, total, balance] = await Promise.all([
      this.prisma.creditLedger.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take,
        skip,
        include: { post: { select: { title: true } } },
      }),
      this.prisma.creditLedger.count({ where }),
      this.balanceOf(accountType, accountId),
    ]);

    return {
      accountType,
      balance,
      total,
      entries: rows.map((row) => ({
        id: row.id,
        amount: row.amount,
        reason: row.reason,
        postId: row.postId,
        postTitle: row.post?.title ?? null,
        createdAt: row.createdAt,
      })),
    };
  }

  /**
   * The row the ledger is keyed by. An individual posts as themselves; an
   * organisation or institution posts as the body it administers, so its
   * balance belongs to that body and not to the person signed in.
   *
   * Membership is resolved by the same RbacService the guards use, so there is
   * one definition of "the organisation this user runs".
   */
  private async resolveAccountId(
    userId: string,
    accountType: AccountType,
  ): Promise<string> {
    if (accountType === 'individual') return userId;

    const membership =
      accountType === 'organization'
        ? await this.rbac.findActiveOrgAdmin(userId)
        : await this.rbac.findActiveInstitutionAdmin(userId);

    const accountId = membership ? Object.values(membership)[0] : null;
    if (!accountId) {
      // An account of this type with no active membership cannot have a
      // balance to report. Same 403 text as every other refusal, so the answer
      // says nothing about what was missing.
      this.logger.error(
        `${accountType} account ${userId} has no active membership`,
      );
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    return accountId;
  }

  /**
   * Balance of one account = the sum of its ledger rows, read from the
   * credit_balances view that Prisma does not model.
   *
   * The view groups by account, so an account that has never been charged or
   * topped up returns NO row at all - not a row of zero. That case is a brand
   * new account, which plainly holds 0, so it must not come back as undefined.
   */
  private async balanceOf(
    accountType: AccountType,
    accountId: string,
  ): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ balance: number }[]>`
      SELECT balance FROM credit_balances
      WHERE account_type = ${accountType} AND account_id = ${accountId}::uuid`;

    return rows.length === 0 ? 0 : rows[0].balance;
  }
}
