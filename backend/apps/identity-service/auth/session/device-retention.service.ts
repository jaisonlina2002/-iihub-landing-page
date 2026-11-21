import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { TrustedDeviceService } from './trusted-device.service';
import { runsBackgroundWork } from '../../../../libs/common/app-role';

/** How often the sweep runs. */
export const DEVICE_SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Session end history is kept for 90 days (M2-6-16C). */
export const SESSION_HISTORY_RETENTION_DAYS = 90;

/**
 * Removes devices a person has not used for the retention window (M2-6-12A)
 * and prunes session-end history after 90 days (M2-6-16C).
 *
 * The privacy baseline asks that every table has a retention rule, and that
 * the rule is enforced rather than only written down. The sweep runs at
 * start-up and then every six hours, with the count logged. The timer never
 * keeps the process alive.
 */
@Injectable()
export class DeviceRetentionService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DeviceRetentionService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly devices: TrustedDeviceService,
    private readonly prisma: PrismaService,
  ) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
    if (process.env.NODE_ENV === 'test') return;
    void this.sweepSafely();
    this.timer = setInterval(() => void this.sweepSafely(), DEVICE_SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Deletes devices not seen for the retention window. Returns how many. */
  async sweep(now: Date = new Date()): Promise<number> {
    return this.devices.sweepDevices(now);
  }

  /** Removes session history rows older than 90 days (M2-6-16C). */
  async sweepSessionHistory(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - SESSION_HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const result = await this.prisma.userSession.deleteMany({ where: { endedAt: { lt: cutoff } } });
    return result.count;
  }

  private async sweepSafely(): Promise<void> {
    try {
      const removed = await this.sweep();
      if (removed > 0) this.logger.log(`device.retention removed=${removed}`);
      const historyRemoved = await this.sweepSessionHistory();
      if (historyRemoved > 0) this.logger.log(`session.history.retention removed=${historyRemoved}`);
    } catch (error) {
      this.logger.warn(
        `device.retention.failed ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }
}
