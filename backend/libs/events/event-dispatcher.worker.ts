import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { runsBackgroundWork } from '../common/app-role';
import { EventOutboxService } from './event-outbox.service';
import { NatsEventPublisher } from './event-publisher';
import { ProcessedEventsService } from './processed-events.service';

export const DISPATCH_INTERVAL_MS = 1_000;
export const PURGE_INTERVAL_MS = 6 * 60 * 60_000;

/**
 * Publishes the outbox to NATS every second, and deletes old outbox and
 * processed-event rows every 6 hours. Runs only in the worker role (the async
 * container); safe on several copies at once (rows are claimed with SKIP
 * LOCKED). Off under test.
 */
@Injectable()
export class EventDispatcherWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EventDispatcherWorker.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private dispatching = false;

  constructor(
    private readonly outbox: EventOutboxService,
    private readonly publisher: NatsEventPublisher,
    private readonly processed: ProcessedEventsService,
  ) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
    if (process.env.NODE_ENV === 'test' || process.env.EVENT_DISPATCHER === 'off') return;
    if (!this.publisher.isConfigured()) {
      this.logger.warn('events.dispatcher.off NATS_URL is not set; events stay in the outbox');
      return;
    }
    this.every(DISPATCH_INTERVAL_MS, () => this.dispatch());
    this.every(PURGE_INTERVAL_MS, () => Promise.all([this.outbox.purge(), this.processed.purge()]));
  }

  onModuleDestroy(): void {
    this.timers.forEach(clearInterval);
  }

  /** Publishes what is due; a second call while one is running is skipped. */
  async dispatch(): Promise<number> {
    if (this.dispatching) return 0;
    this.dispatching = true;
    try {
      return await this.outbox.dispatch(this.publisher);
    } finally {
      this.dispatching = false;
    }
  }

  private every(ms: number, job: () => Promise<unknown>): void {
    const run = () => void job().catch((error: unknown) => this.logger.warn(`events.job.failed ${error instanceof Error ? error.message : 'unknown'}`));
    const timer = setInterval(run, ms);
    timer.unref();
    this.timers.push(timer);
  }
}
