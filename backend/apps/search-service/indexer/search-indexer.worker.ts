import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';
import {
  AckPolicy,
  DeliverPolicy,
  ReplayPolicy,
  jetstream,
  jetstreamManager,
  type ConsumerMessages,
  type JetStreamManager,
} from '@nats-io/jetstream';
import { connect, type NatsConnection } from '@nats-io/transport-node';

import { runsBackgroundWork } from '../../../libs/common/app-role';
import { EVENT_STREAM } from '../../../libs/contracts/events';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import { OpenSearchClient } from '../../../libs/search/opensearch.client';
import { SearchDlqService } from './search-dlq.service';
import { SearchIndexService } from './search-index.service';

export const SEARCH_INDEXER_CONSUMER = 'search-indexer';
export const SEARCH_INDEXER_BATCH = 100;
export const SEARCH_INDEXER_FETCH_EXPIRES_MS = 1_000;
export const SEARCH_INDEXER_ACK_WAIT_MS = 30_000;
export const SEARCH_INDEXER_MAX_DELIVER = 5;
export const SEARCH_INDEXER_RETRY_MS = 5_000;

/**
 * The indexer runs in the worker role only. It is off when the engine, the bus
 * or the role is absent, and `SEARCH_INDEXER=off` switches it off explicitly.
 */
export function searchIndexerEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!runsBackgroundWork(env)) return false;
  if (env.NODE_ENV === 'test') return false;
  if ((env.SEARCH_INDEXER ?? '').trim().toLowerCase() === 'off') return false;
  return (env.OPENSEARCH_URL ?? '').trim() !== '' && (env.NATS_URL ?? '').trim() !== '';
}

/** The part of a JetStream message the indexer needs; keeps the tests small. */
export interface IndexerMessage {
  data: Uint8Array;
  info: { deliveryCount: number };
  ack(): void;
  nak(millis?: number): void;
  term(reason?: string): void;
}

interface ParsedEvent {
  message: IndexerMessage;
  subject: string;
  payload: unknown;
  occurredAt: string | null;
}

/**
 * Reads the outbox events from NATS JetStream and writes the current rows to
 * OpenSearch in batches.
 *
 * An event is acknowledged only after the bulk write succeeds. A failed batch
 * is redelivered with a short wait; after the last allowed delivery the event
 * is terminated and logged, which is the dead-letter signal until a separate
 * DLQ stream exists. Nothing here waits on the engine inside a request.
 */
@Injectable()
export class SearchIndexerWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SearchIndexerWorker.name);
  private running = false;
  private connection: NatsConnection | null = null;
  private messages: ConsumerMessages | null = null;

  constructor(
    private readonly index: SearchIndexService,
    private readonly metrics: SearchMetricsService,
    private readonly client: OpenSearchClient,
    @Optional() private readonly dlq?: SearchDlqService,
  ) {}

  onApplicationBootstrap(): void {
    if (!searchIndexerEnabled()) {
      if (this.client.isEnabled() && runsBackgroundWork()) {
        this.logger.warn('search.indexer.off Set OPENSEARCH_URL and NATS_URL in a worker role to index.');
      }
      return;
    }
    this.running = true;
    void this.run();
  }

  async onModuleDestroy(): Promise<void> {
    this.running = false;
    await this.messages?.close().catch(() => undefined);
    this.messages = null;
    await this.closeConnection();
  }

  /**
   * Handles one fetched batch. Public so a unit test can drive it without a
   * broker; the worker itself only calls it from the consume loop.
   */
  async handleMessages(messages: readonly IndexerMessage[]): Promise<void> {
    const parsed: ParsedEvent[] = [];
    for (const message of messages) {
      const event = readEvent(message.data);
      if (event === null) {
        message.term('invalid-event');
        this.metrics.recordIndex('ignored');
        continue;
      }
      parsed.push({ message, ...event });
    }
    if (parsed.length === 0) return;

    try {
      const result = await this.index.applyBatch(
        parsed.map((event) => ({ subject: event.subject, payload: event.payload })),
      );
      for (const event of parsed) event.message.ack();

      const lagSeconds = newestLagSeconds(parsed);
      if (result.indexed > 0) this.metrics.recordIndex('indexed', result.indexed, lagSeconds);
      if (result.deleted > 0) this.metrics.recordIndex('deleted', result.deleted, lagSeconds);
      if (result.ignored > 0) this.metrics.recordIndex('ignored', result.ignored, lagSeconds);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      this.metrics.recordIndex('failed', parsed.length);
      this.logger.warn(`search.indexer.batch.failed ${message}`);
      for (const event of parsed) {
        if (event.message.info.deliveryCount >= SEARCH_INDEXER_MAX_DELIVER) {
          try {
            if (this.dlq) {
              await this.dlq.enqueue({
                subject: event.subject,
                payload: { subject: event.subject, payload: event.payload, occurredAt: event.occurredAt },
                error: message,
                attempts: event.message.info.deliveryCount,
              });
              event.message.ack();
            } else {
              event.message.term('search-index-failed');
              this.logger.error(`search.indexer.event.dead subject=${event.subject}`);
            }
          } catch (dlqError) {
            const dlqMessage = dlqError instanceof Error ? dlqError.message : 'unknown';
            this.logger.warn(`search.dlq.enqueue_failed subject=${event.subject} error=${dlqMessage}`);
            event.message.nak(SEARCH_INDEXER_RETRY_MS);
          }
        } else {
          event.message.nak(SEARCH_INDEXER_RETRY_MS);
        }
      }
    }
  }

  private async run(): Promise<void> {
    let waitMs = 2_000;
    while (this.running) {
      try {
        await this.consume();
        waitMs = 2_000;
      } catch (error) {
        if (!this.running) return;
        this.logger.warn(`search.indexer.reconnect ${error instanceof Error ? error.message : 'unknown'}`);
        await this.closeConnection();
        await delay(waitMs);
        waitMs = Math.min(waitMs * 2, 60_000);
      }
    }
  }

  private async consume(): Promise<void> {
    await this.index.ensureIndices();

    const nc = await connect({
      servers: process.env.NATS_URL!.split(','),
      name: `i2hub-search-indexer-${process.env.APP_ROLE || 'all'}`,
      token: process.env.NATS_TOKEN || undefined,
      maxReconnectAttempts: -1,
    });
    this.connection = nc;

    const jsm = await jetstreamManager(nc);
    await ensureConsumer(jsm);
    const js = jetstream(nc);
    const consumer = await js.consumers.get(EVENT_STREAM, SEARCH_INDEXER_CONSUMER);
    this.logger.log(`search.indexer.started stream=${EVENT_STREAM} consumer=${SEARCH_INDEXER_CONSUMER}`);

    while (this.running) {
      const batch = await consumer.fetch({
        max_messages: SEARCH_INDEXER_BATCH,
        expires: SEARCH_INDEXER_FETCH_EXPIRES_MS,
      });
      this.messages = batch;
      const fetched: IndexerMessage[] = [];
      for await (const message of batch) fetched.push(message);
      this.messages = null;
      if (fetched.length > 0) await this.handleMessages(fetched);
    }
  }

  private async closeConnection(): Promise<void> {
    const nc = this.connection;
    this.connection = null;
    if (nc) await nc.drain().catch(() => undefined);
  }
}

async function ensureConsumer(jsm: JetStreamManager): Promise<void> {
  try {
    await jsm.consumers.info(EVENT_STREAM, SEARCH_INDEXER_CONSUMER);
    return;
  } catch {
    // Missing consumer (or a fresh stream): create it below.
  }
  await jsm.consumers.add(EVENT_STREAM, {
    durable_name: SEARCH_INDEXER_CONSUMER,
    description: 'Builds the OpenSearch read model from outbox events.',
    ack_policy: AckPolicy.Explicit,
    deliver_policy: DeliverPolicy.All,
    replay_policy: ReplayPolicy.Instant,
    filter_subject: 'i2hub.>',
    ack_wait: SEARCH_INDEXER_ACK_WAIT_MS * 1_000_000,
    max_deliver: SEARCH_INDEXER_MAX_DELIVER,
    max_ack_pending: SEARCH_INDEXER_BATCH,
  });
}

function readEvent(data: Uint8Array): Omit<ParsedEvent, 'message'> | null {
  try {
    const value = JSON.parse(Buffer.from(data).toString('utf8')) as {
      subject?: unknown;
      payload?: unknown;
      occurredAt?: unknown;
    };
    if (typeof value.subject !== 'string') return null;
    return {
      subject: value.subject,
      payload: value.payload,
      occurredAt: typeof value.occurredAt === 'string' ? value.occurredAt : null,
    };
  } catch {
    return null;
  }
}

function newestLagSeconds(events: readonly ParsedEvent[]): number | undefined {
  let lag: number | undefined;
  const now = Date.now();
  for (const event of events) {
    if (event.occurredAt === null) continue;
    const occurredAt = Date.parse(event.occurredAt);
    if (Number.isNaN(occurredAt)) continue;
    const seconds = Math.max(0, (now - occurredAt) / 1_000);
    lag = lag === undefined ? seconds : Math.max(lag, seconds);
  }
  return lag;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref();
  });
}
