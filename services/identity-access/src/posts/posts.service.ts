import { ForbiddenException, Injectable, Logger } from '@nestjs/common';

import { FORBIDDEN_MESSAGE } from '../auth/rbac/rbac.constants';
import { RbacService } from '../auth/rbac/rbac.service';
import type { AccountType } from '../auth/rbac/rbac.types';
import { PrismaService } from '../prisma/prisma.service';
import { POST_DOMAINS, POST_TYPES } from './post-types.constants';

/**
 * M2-5-PST-02: one reliable contract for the post catalog and for whether the
 * signed-in account may publish.
 *
 * The catalog is pure configuration - no query, no session - so a visitor or a
 * zero-credit account can always see what the platform accepts. The pre-flight
 * is per account and reads only rows the session resolved, so one account can
 * never learn or spend another's balance.
 */

/**
 * What a publish costs, in credits. Fixed by the database rather than tuned
 * here: the posts_post_type ledger check in migration 20261026100000 allows
 * reason 'publish' only with amount -1, so every publish debits exactly one.
 */
export const PUBLISH_COST = 1;

/** Why the account cannot publish. Null when it can. */
export type PreFlightReason = 'INSUFFICIENT_CREDITS' | null;

export interface CreditPreFlight {
  accountType: AccountType;
  balance: number;
  canPublish: boolean;
  reason: PreFlightReason;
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
  async creditPreFlight(
    userId: string,
    accountType: AccountType,
  ): Promise<CreditPreFlight> {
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
