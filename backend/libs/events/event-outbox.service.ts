import { Injectable, Logger } from '@nestjs/common';

import { Prisma } from '../database/generated/prisma/client';
import { PrismaService } from '../database/postgres/prisma.service';
import { isEventSubject, type EventEnvelope, type NewEvent } from '../contracts/events';
import { EVENT_PUBLISHER_NOT_CONFIGURED, type EventPublisher } from './event-publisher';

/** A row is tried this many times (with growing waits) before it is marked failed. */
export const MAX_ATTEMPTS = 8;
/** How long a dispatcher holds rows it claimed; if it dies, another retries after this. */
export const LEASE_SECONDS = 60;
export const DISPATCH_BATCH = 200;
/** Published and failed rows are deleted after this long (payloads can name people). */
export const OUTBOX_RETENTION_DAYS = 7;

type Db = Pick<Prisma.TransactionClient, 'eventOutbox'>;

interface Claimed {
  id: string;
  subject: string;
  payload: unknown;
  request_id: string | null;
  attempts: number;
  created_at: Date;
}

/**
 * The transactional outbox for events between services.
 *
 * A service calls add(event, tx) inside the transaction that makes the change,
 * so the event exists exactly when the change does. The dispatcher calls
 * dispatch(): rows are claimed with FOR UPDATE SKIP LOCKED and leased, so
 * several dispatchers can run at once, and published with the row id as the
 * JetStream message id, so a row published twice is kept once.
 */
@Injectable()
export class EventOutboxService {
  private readonly logger = new Logger(EventOutboxService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Queues an event. Pass the transaction client so it commits with the change. */
  async add(event: NewEvent, db: Db = this.prisma): Promise<string> {
    if (!isEventSubject(event.subject)) {
      throw new Error(`Event subject "${event.subject}" must look like i2hub.<service>.<entity>.<verb>.v<N>.`);
    }
    const row = await db.eventOutbox.create({
      data: {
        subject: event.subject,
        payload: event.payload as Prisma.InputJsonValue,
        requestId: event.requestId ? event.requestId.slice(0, 64) : null,
      },
      select: { id: true },
    });
    return row.id;
  }

  /** Publishes what is due. Returns how many were published. */
  async dispatch(publisher: EventPublisher, limit = DISPATCH_BATCH): Promise<number> {
    if (!publisher.isConfigured()) return 0;
    const claimed = await this.prisma.$queryRaw<Claimed[]>(Prisma.sql`
      UPDATE event_outbox
         SET attempts = attempts + 1,
             next_attempt_at = now() + make_interval(secs => ${LEASE_SECONDS})
       WHERE id IN (
         SELECT id FROM event_outbox
          WHERE status = 'pending' AND next_attempt_at <= now()
          ORDER BY next_attempt_at
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED)
      RETURNING id, subject, payload, request_id, attempts, created_at`);

    // Oldest first. Order is best effort only: a row that fails waits while
    // later ones go out, so consumers must not depend on strict order.
    claimed.sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
    let published = 0;
    for (const row of claimed) {
      const envelope: EventEnvelope = {
        id: row.id,
        subject: row.subject,
        occurredAt: row.created_at.toISOString(),
        requestId: row.request_id,
        payload: row.payload,
      };
      try {
        await publisher.publish(envelope);
        await this.prisma.eventOutbox.update({
          where: { id: row.id },
          data: { status: 'published', publishedAt: new Date() },
        });
        published += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'unknown';
        if (message === EVENT_PUBLISHER_NOT_CONFIGURED) {
          await this.release(claimed.slice(claimed.indexOf(row)));
          break;
        }
        const give = row.attempts >= MAX_ATTEMPTS;
        await this.retryOrFail(row.id, row.attempts, give);
        this.logger.warn(`event.publish.failed id=${row.id} subject=${row.subject} attempt=${row.attempts}${give ? ' (given up)' : ''} ${message}`);
        // The bus is likely down: leave the rest for the next run instead of failing each one.
        await this.release(claimed.slice(claimed.indexOf(row) + 1));
        break;
      }
    }
    return published;
  }

  /** Deletes published and failed rows past the retention window. */
  async purge(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - OUTBOX_RETENTION_DAYS * 86_400_000);
    const { count } = await this.prisma.eventOutbox.deleteMany({
      where: { status: { in: ['published', 'failed'] }, createdAt: { lt: cutoff } },
    });
    return count;
  }

  /** Gives claimed rows back untouched: due now, and the attempt not counted. */
  private async release(rows: Claimed[]): Promise<void> {
    if (rows.length === 0) return;
    await this.prisma.$executeRaw(Prisma.sql`
      UPDATE event_outbox
         SET attempts = attempts - 1, next_attempt_at = now()
       WHERE id IN (${Prisma.join(rows.map((r) => Prisma.sql`${r.id}::uuid`))}) AND status = 'pending'`);
  }

  private retryOrFail(id: string, attempts: number, give: boolean) {
    // 2, 8, 18, 32 ... seconds, capped at 10 minutes
    const wait = Math.min(attempts * attempts * 2_000, 10 * 60_000);
    return this.prisma.eventOutbox.update({
      where: { id },
      data: give ? { status: 'failed' } : { nextAttemptAt: new Date(Date.now() + wait) },
    });
  }
}
