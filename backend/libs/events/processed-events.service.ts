import { Injectable } from '@nestjs/common';

import { Prisma } from '../database/generated/prisma/client';
import { PrismaService } from '../database/postgres/prisma.service';

/** A redelivered event is recognised for this long (far beyond any redelivery). */
export const PROCESSED_RETENTION_DAYS = 30;
const CONSUMER_NAME = /^[a-z][a-z0-9-]{1,59}$/;

/**
 * Makes an event consumer idempotent. The consumer applies its change and
 * records the event id in ONE transaction:
 *
 *   const applied = await processed.once('notification-post-published', event.id, async (tx) => {
 *     await tx.something.create(...);
 *   });
 *
 * A second delivery of the same event finds the id and does nothing. If the
 * change fails, nothing is recorded and the redelivery tries again.
 */
@Injectable()
export class ProcessedEventsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Runs `apply` once per (consumer, event id). Returns false when it was already applied. */
  async once(consumer: string, eventId: string, apply: (tx: Prisma.TransactionClient) => Promise<void>): Promise<boolean> {
    if (!CONSUMER_NAME.test(consumer)) throw new Error(`Consumer name "${consumer}" must be lowercase letters, digits and dashes.`);
    return this.prisma.$transaction(async (tx) => {
      const inserted = await tx.$executeRaw(Prisma.sql`
        INSERT INTO processed_events (consumer, event_id) VALUES (${consumer}, ${eventId}::uuid)
        ON CONFLICT DO NOTHING`);
      if (inserted === 0) return false;
      await apply(tx);
      return true;
    });
  }

  async purge(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - PROCESSED_RETENTION_DAYS * 86_400_000);
    const { count } = await this.prisma.processedEvent.deleteMany({ where: { processedAt: { lt: cutoff } } });
    return count;
  }
}
