import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { DigestService } from './digest.service';
import { EmailOutboxService } from './email-outbox.service';
import { runsBackgroundWork } from '../common/app-role';

export const DRAIN_INTERVAL_MS = 30_000;
export const DIGEST_INTERVAL_MS = 5 * 60_000;
export const PURGE_INTERVAL_MS = 6 * 60 * 60_000;

/**
 * Runs the email jobs on timers: send what is queued every 30 seconds, look for
 * digests that are due every 5 minutes, delete old sent emails every 6 hours.
 * Every job is safe to run on several instances at once (see the services), and
 * none of them keeps the process alive. Off under test.
 */
@Injectable()
export class MailWorkerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MailWorkerService.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private draining = false;

  constructor(
    private readonly outbox: EmailOutboxService,
    private readonly digest: DigestService,
  ) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
    if (process.env.NODE_ENV === 'test' || process.env.MAIL_WORKER === 'off') return;
    this.every(DRAIN_INTERVAL_MS, () => this.drain());
    this.every(DIGEST_INTERVAL_MS, () => this.digest.run());
    this.every(PURGE_INTERVAL_MS, () => this.outbox.purge());
  }

  onModuleDestroy(): void {
    this.timers.forEach(clearInterval);
  }

  /** Sends what is due; a second call while one is running is skipped. */
  async drain(): Promise<number> {
    if (this.draining) return 0;
    this.draining = true;
    try {
      return await this.outbox.drain();
    } finally {
      this.draining = false;
    }
  }

  private every(ms: number, job: () => Promise<unknown>): void {
    const run = () => void job().catch((error: unknown) => this.logger.warn(`mail.job.failed ${error instanceof Error ? error.message : 'unknown'}`));
    const timer = setInterval(run, ms);
    timer.unref();
    this.timers.push(timer);
  }
}
