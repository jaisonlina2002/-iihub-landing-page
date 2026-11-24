import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { runsBackgroundWork } from '../../../../libs/common/app-role';
import { AttachmentScanService } from './attachment-scan.service';

export const SCAN_INTERVAL_MS = 2_000;
export const PURGE_INTERVAL_MS = 6 * 60 * 60_000;

/**
 * Scans waiting post attachments every 2 seconds and deletes expired infected
 * and failed ones every 6 hours. Worker role only (the async container); safe
 * on several copies (rows are claimed with SKIP LOCKED). Off under test and
 * with ATTACHMENT_SCAN_WORKER=off.
 */
@Injectable()
export class AttachmentScanWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AttachmentScanWorker.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private scanning = false;

  constructor(private readonly scans: AttachmentScanService) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
    if (process.env.NODE_ENV === 'test' || process.env.ATTACHMENT_SCAN_WORKER === 'off') return;
    this.every(SCAN_INTERVAL_MS, () => this.scan());
    this.every(PURGE_INTERVAL_MS, () => this.scans.purgeExpired());
  }

  onModuleDestroy(): void {
    this.timers.forEach(clearInterval);
  }

  /** One pass; a second call while one is running is skipped. */
  async scan(): Promise<void> {
    if (this.scanning) return;
    this.scanning = true;
    try {
      await this.scans.scanDue();
    } finally {
      this.scanning = false;
    }
  }

  private every(ms: number, job: () => Promise<unknown>): void {
    const run = () => void job().catch((error: unknown) => this.logger.warn(`attachment.scan.job.failed ${error instanceof Error ? error.message : 'unknown'}`));
    const timer = setInterval(run, ms);
    timer.unref();
    this.timers.push(timer);
  }
}
