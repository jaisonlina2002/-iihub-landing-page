import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { MediaAssetsService } from './media-assets.service';
import { runsBackgroundWork } from '../../../libs/common/app-role';

export const MEDIA_WORKER_INTERVAL_MS = 2_000;
export const MEDIA_PURGE_INTERVAL_MS = 5 * 60_000;
export const MEDIA_SWEEP_INTERVAL_MS = 60 * 60_000;

/**
 * Runs the image queue inside every API instance: claims pending images every
 * 2 seconds (lease + SKIP LOCKED, so instances never process the same image),
 * purges deleted images every 5 minutes, and sweeps orphaned quarantine files
 * hourly. Off under test and with MEDIA_WORKER=off.
 */
@Injectable()
export class MediaWorkerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MediaWorkerService.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private draining = false;

  constructor(private readonly assets: MediaAssetsService) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
    if (process.env.NODE_ENV === 'test' || process.env.MEDIA_WORKER === 'off') return;
    this.every(MEDIA_WORKER_INTERVAL_MS, async () => {
      if (this.draining) return;
      this.draining = true;
      try {
        // Keep going while there is a full batch waiting.
        while ((await this.assets.drain()) > 0);
      } finally {
        this.draining = false;
      }
    });
    this.every(MEDIA_PURGE_INTERVAL_MS, () => this.assets.purge());
    this.every(MEDIA_SWEEP_INTERVAL_MS, () => this.assets.sweepQuarantine());
  }

  onModuleDestroy(): void {
    this.timers.forEach(clearInterval);
  }

  private every(ms: number, job: () => Promise<unknown>): void {
    const run = () =>
      void job().catch((error: unknown) =>
        this.logger.warn(`media.worker.failed ${error instanceof Error ? error.message.slice(0, 120) : 'unknown'}`),
      );
    const timer = setInterval(run, ms);
    timer.unref();
    this.timers.push(timer);
  }
}
