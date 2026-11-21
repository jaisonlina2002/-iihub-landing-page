import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { connect, headers, type NatsConnection } from '@nats-io/transport-node';
import { jetstream, jetstreamManager, type JetStreamClient } from '@nats-io/jetstream';

import { EVENT_HEADERS, EVENT_STREAM, EVENT_STREAM_SUBJECTS, type EventEnvelope } from '../contracts/events';

export const EVENT_PUBLISHER_NOT_CONFIGURED = 'event publisher not configured';

/** Publishes one event to the bus. The outbox dispatcher is the only caller. */
export interface EventPublisher {
  isConfigured(): boolean;
  publish(event: EventEnvelope): Promise<void>;
}

/** JetStream drops a second message with the same id inside this window. */
export const DUPLICATE_WINDOW_MS = 10 * 60_000;
/** Events are kept on the bus this long, so a consumer that was down can catch up. */
export const STREAM_MAX_AGE_MS = 7 * 86_400_000;
/** And never more than this on disk (NATS_STREAM_MAX_BYTES overrides). */
export const STREAM_MAX_BYTES = 2 * 1024 ** 3;

/**
 * NATS JetStream publisher. Off when NATS_URL is unset (unit tests, a
 * developer without the bus): the outbox keeps its rows until a bus exists.
 * Connects on first use and creates or updates the stream, so a fresh NATS
 * needs no manual set-up.
 */
@Injectable()
export class NatsEventPublisher implements EventPublisher, OnModuleDestroy {
  private readonly logger = new Logger(NatsEventPublisher.name);
  private connection: Promise<{ nc: NatsConnection; js: JetStreamClient }> | null = null;

  isConfigured(): boolean {
    return Boolean(process.env.NATS_URL);
  }

  async publish(event: EventEnvelope): Promise<void> {
    if (!this.isConfigured()) throw new Error(EVENT_PUBLISHER_NOT_CONFIGURED);
    const { js } = await this.connect();
    const h = headers();
    h.set(EVENT_HEADERS.occurredAt, event.occurredAt);
    if (event.requestId) h.set(EVENT_HEADERS.requestId, event.requestId);
    await js.publish(event.subject, JSON.stringify(event), { msgID: event.id, headers: h, timeout: 5_000 });
  }

  async onModuleDestroy(): Promise<void> {
    const current = this.connection;
    this.connection = null;
    if (current) await current.then(({ nc }) => nc.drain()).catch(() => undefined);
  }

  private connect() {
    if (!this.connection) {
      this.connection = this.open().catch((error: unknown) => {
        this.connection = null; // try again on the next call
        throw error;
      });
    }
    return this.connection;
  }

  private async open() {
    const nc = await connect({
      servers: process.env.NATS_URL!.split(','),
      name: `i2hub-${process.env.APP_ROLE || 'all'}`,
      token: process.env.NATS_TOKEN || undefined,
      maxReconnectAttempts: -1,
    });
    const jsm = await jetstreamManager(nc);
    const config = {
      name: EVENT_STREAM,
      subjects: EVENT_STREAM_SUBJECTS,
      max_age: STREAM_MAX_AGE_MS * 1_000_000, // nanoseconds
      max_bytes: Number(process.env.NATS_STREAM_MAX_BYTES) || STREAM_MAX_BYTES,
      duplicate_window: DUPLICATE_WINDOW_MS * 1_000_000,
    };
    try {
      await jsm.streams.info(EVENT_STREAM);
      await jsm.streams.update(EVENT_STREAM, config);
    } catch {
      await jsm.streams.add(config);
    }
    this.logger.log(`events.bus.connected stream=${EVENT_STREAM}`);
    return { nc, js: jetstream(nc) };
  }
}
