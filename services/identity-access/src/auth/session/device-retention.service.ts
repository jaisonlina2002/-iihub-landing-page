import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { TrustedDeviceService } from './trusted-device.service';

/** How often the sweep runs. */
export const DEVICE_SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * Removes devices a person has not used for the retention window
 * (M2-6-12A).
 *
 * The privacy baseline asks that every table has a retention rule, and that
 * the rule is enforced rather than only written down. Notifications use the
 * same shape: a sweep at start-up and then every six hours, in bounded
 * batches, with the count logged. The timer never keeps the process alive.
 */
@Injectable()
export class DeviceRetentionService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DeviceRetentionService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly devices: TrustedDeviceService) {}

  onApplicationBootstrap(): void {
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

  private async sweepSafely(): Promise<void> {
    try {
      const removed = await this.sweep();
      if (removed > 0) this.logger.log(`device.retention removed=${removed}`);
    } catch (error) {
      this.logger.warn(
        `device.retention.failed ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }
}
