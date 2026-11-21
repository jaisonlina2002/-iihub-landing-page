import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { AlertMatcherService } from './alert-matcher.service';
import { runsBackgroundWork } from '../../../libs/common/app-role';

export const MATCH_INTERVAL_MS = 15_000;
export const MATCH_PURGE_INTERVAL_MS = 6 * 60 * 60_000;

/**
 * The safety net behind "match this post when it is published": every 15 seconds it
 * claims any alert_match_jobs the publish path did not finish (a restart, a crash, a
 * failure) and runs them. Safe on several instances at once. Off under test.
 */
@Injectable()
export class AlertWorkerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AlertWorkerService.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(private readonly matcher: AlertMatcherService) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
    if (process.env.NODE_ENV === 'test' || process.env.ALERT_WORKER === 'off') return;
    this.every(MATCH_INTERVAL_MS, async () => {
      if (this.running) return;
      this.running = true;
      try {
        await this.matcher.drain();
      } finally {
        this.running = false;
      }
    });
    this.every(MATCH_PURGE_INTERVAL_MS, () => this.matcher.purge());
  }

  onModuleDestroy(): void {
    this.timers.forEach(clearInterval);
  }

  private every(ms: number, job: () => Promise<unknown>): void {
    const run = () => void job().catch((error: unknown) => this.logger.warn(`alert.job.failed ${error instanceof Error ? error.message : 'unknown'}`));
    const timer = setInterval(run, ms);
    timer.unref();
    this.timers.push(timer);
  }
}
