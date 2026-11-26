import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { InstitutionPostFanoutService } from './institution-post-fanout.service';
import { runsBackgroundWork } from '../../../libs/common/app-role';

export const INSTITUTION_FANOUT_INTERVAL_MS = 15_000;
export const INSTITUTION_FANOUT_PURGE_INTERVAL_MS = 6 * 60 * 60_000;

/**
 * The safety net for "Notify my students": every 15 seconds it claims any
 * institution_fanout_jobs the publish fast path did not finish (a restart, a
 * failure, a large institution) and advances them; finished jobs are purged
 * after a week. Safe on several instances at once (lease + SKIP LOCKED).
 * Off under test, or with INSTITUTION_FANOUT_WORKER=off.
 */
@Injectable()
export class InstitutionFanoutWorkerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(InstitutionFanoutWorkerService.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(private readonly fanout: InstitutionPostFanoutService) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test' || process.env.INSTITUTION_FANOUT_WORKER === 'off') return;
    // Only the worker (async) container runs it, never each http copy.
    if (!runsBackgroundWork()) return;
    this.every(INSTITUTION_FANOUT_INTERVAL_MS, async () => {
      if (this.running) return;
      this.running = true;
      try {
        await this.fanout.drain();
      } finally {
        this.running = false;
      }
    });
    this.every(INSTITUTION_FANOUT_PURGE_INTERVAL_MS, () => this.fanout.purge());
  }

  onModuleDestroy(): void {
    this.timers.forEach(clearInterval);
  }

  private every(ms: number, job: () => Promise<unknown>): void {
    const run = () =>
      void job().catch((error: unknown) =>
        this.logger.warn(`institution.fanout.job.failed ${error instanceof Error ? error.message : 'unknown'}`),
      );
    const timer = setInterval(run, ms);
    timer.unref();
    this.timers.push(timer);
  }
}
