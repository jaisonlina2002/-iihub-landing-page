import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { OrgPostFanoutService } from './org-post-fanout.service';
import { runsBackgroundWork } from '../../../libs/common/app-role';

export const FANOUT_INTERVAL_MS = 15_000;
export const FANOUT_PURGE_INTERVAL_MS = 6 * 60 * 60_000;

/**
 * The safety net for durable follower fan-out (B.1): every 15 seconds it
 * claims any org_fanout_jobs the publish fast path did not finish (a restart,
 * a crash, a failure) and advances them; finished jobs are purged after a
 * week. Safe on several instances at once (lease + SKIP LOCKED). Off under test.
 */
@Injectable()
export class OrgFanoutWorkerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OrgFanoutWorkerService.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(private readonly fanout: OrgPostFanoutService) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
    if (process.env.NODE_ENV === 'test' || process.env.ORG_FANOUT_WORKER === 'off') return;
    this.every(FANOUT_INTERVAL_MS, async () => {
      if (this.running) return;
      this.running = true;
      try {
        await this.fanout.drain();
      } finally {
        this.running = false;
      }
    });
    this.every(FANOUT_PURGE_INTERVAL_MS, () => this.fanout.purge());
  }

  onModuleDestroy(): void {
    this.timers.forEach(clearInterval);
  }

  private every(ms: number, job: () => Promise<unknown>): void {
    const run = () => void job().catch((error: unknown) => this.logger.warn(`org.fanout.job.failed ${error instanceof Error ? error.message : 'unknown'}`));
    const timer = setInterval(run, ms);
    timer.unref();
    this.timers.push(timer);
  }
}
