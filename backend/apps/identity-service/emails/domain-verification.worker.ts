import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';
import type Redis from 'ioredis';

import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { runsBackgroundWork } from '../../../libs/common/app-role';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { DomainVerificationService } from './domain-verification.service';
import { EmailDomainListService } from './email-domain-list.service';

/** How often the free-mail list is compared with the last one the ticks were checked against. */
const CHECK_INTERVAL_MS = 5 * 60 * 1000;
/** A secondary address never proved is forgotten after this long (retention). */
export const UNVERIFIED_EMAIL_DAYS = 7;
/** Rows deleted per statement, so a purge never holds a long lock. */
export const UNVERIFIED_PURGE_BATCH = 1000;
/** The list fingerprint the ticks were last reconciled against. */
export const LIST_VERSION_KEY = 'emails:free-domains:reconciled';
const LOCK_KEY = 'emails:badge:reconcile:lock';
const LOCK_SECONDS = 30 * 60;

/**
 * Keeps the verified ticks in step with the free-mail list, and enforces the
 * user_emails retention rule:
 *   - at start-up and every five minutes, if the list's fingerprint differs
 *     from the one last reconciled, every possibly-wrong tick is re-checked.
 *     On a fresh release nothing is recorded yet, so this is also the one-time
 *     backfill that grants existing users their tick;
 *   - secondary addresses never verified are deleted after 7 days.
 * Worker role only, one runner at a time (Redis lock).
 */
@Injectable()
export class DomainVerificationWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DomainVerificationWorker.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly badges: DomainVerificationService,
    private readonly domains: EmailDomainListService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    // Only the worker (async) container runs it, never each http copy.
    if (!runsBackgroundWork()) return;
    void this.tickSafely();
    this.timer = setInterval(() => void this.tickSafely(), CHECK_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Reconciles when the list changed since the last run. Returns whether it ran. */
  async reconcileIfListChanged(): Promise<boolean> {
    if (!this.redis) return false;
    const version = await this.domains.version();
    const last = await this.redis.get(LIST_VERSION_KEY);
    if (last === version) return false;

    const locked = await this.redis.set(LOCK_KEY, '1', 'EX', LOCK_SECONDS, 'NX');
    if (locked !== 'OK') return false;
    try {
      this.domains.forget();
      await this.badges.reconcile(last === null ? 'backfill' : 'list_changed');
      await this.redis.set(LIST_VERSION_KEY, version);
      return true;
    } finally {
      await this.redis.del(LOCK_KEY);
    }
  }

  /** Deletes secondary addresses that were never verified. Returns how many. */
  async purgeUnverified(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - UNVERIFIED_EMAIL_DAYS * 24 * 60 * 60 * 1000);
    let total = 0;
    for (;;) {
      const removed = await this.prisma.$executeRaw(Prisma.sql`
        DELETE FROM user_emails
         WHERE id IN (
           SELECT id FROM user_emails
            WHERE NOT is_verified AND NOT is_primary AND created_at < ${cutoff}
            LIMIT ${UNVERIFIED_PURGE_BATCH})`);
      total += removed;
      if (removed < UNVERIFIED_PURGE_BATCH) return total;
    }
  }

  private async tickSafely(): Promise<void> {
    try {
      await this.reconcileIfListChanged();
      const removed = await this.purgeUnverified();
      if (removed > 0) this.logger.log(`emails.retention removed=${removed}`);
    } catch (error) {
      this.logger.warn(`emails.badge.worker.failed ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }
}
