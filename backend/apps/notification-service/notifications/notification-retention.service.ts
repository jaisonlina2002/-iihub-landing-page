import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { NOTIFICATION_RETENTION_DAYS, NotificationStore } from './notification.store';
import { runsBackgroundWork } from '../../../libs/common/app-role';

/** Sprint 6 baseline: notifications are deleted 60 days after creation. */
export { NOTIFICATION_RETENTION_DAYS };
export const RETENTION_SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * Removes notifications older than the retention window, once at start-up and
 * then every 6 hours. MongoDB's TTL index on created_at already expires them;
 * this is the backstop (for example after the TTL monitor was paused).
 * Preferences are kept forever. The timer never keeps the process alive.
 */
@Injectable()
export class NotificationRetentionService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NotificationRetentionService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly store: NotificationStore) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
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
    return this.store.purgeOlderThan(cutoff);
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
