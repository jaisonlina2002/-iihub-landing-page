import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

/** Sprint 6 baseline: notifications are deleted 60 days after creation. */
export const NOTIFICATION_RETENTION_DAYS = 60;
export const RETENTION_SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Rows removed per statement, so a large backlog never holds a long lock. */
export const RETENTION_BATCH = 5_000;

/**
 * Removes notifications older than the retention window in bounded batches
 * (walking the created_at index), once at start-up and then every 6 hours.
 * Preferences are kept forever. The timer never keeps the process alive.
 */
@Injectable()
export class NotificationRetentionService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NotificationRetentionService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    void this.sweepSafely();
    this.timer = setInterval(() => void this.sweepSafely(), RETENTION_SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    let removed = 0;
    for (;;) {
      const deleted = await this.prisma.$executeRaw`
        DELETE FROM "notifications" WHERE "id" IN (
          SELECT "id" FROM "notifications" WHERE "created_at" < ${cutoff}
          ORDER BY "created_at" LIMIT ${RETENTION_BATCH}
        )`;
      removed += deleted;
      if (deleted < RETENTION_BATCH) return removed;
    }
  }

  private async sweepSafely(): Promise<void> {
    try {
      const removed = await this.sweep();
      if (removed > 0) this.logger.log(`notification.retention removed=${removed}`);
    } catch (error) {
      this.logger.warn(`notification.retention.failed ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }
}
