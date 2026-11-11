import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { NotificationStore } from './notification.store';

/** Marker document in MongoDB `migrations`: present once the copy has finished. */
export const COPY_MARKER = 'notifications_from_postgres';
const BATCH = 1_000;

/**
 * One-time move of notifications from the old PostgreSQL table into MongoDB
 * (2026-11-11, notifications now follow the Master Doc / schema reference).
 *
 * Runs once at start-up, in the background, and only until the marker exists.
 * It walks the old table by primary key in batches of 1,000 and inserts each row
 * with its own id, read flag and date, so nothing a person has seen changes.
 * Inserting is idempotent (the unique (user_id, event_id) index skips anything
 * already copied), so a restart halfway, or two API servers at once, is safe.
 * The PostgreSQL table stays until a later migration drops it, after the copy
 * has been checked on staging.
 */
@Injectable()
export class NotificationCopyService implements OnApplicationBootstrap {
  private readonly logger = new Logger(NotificationCopyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly store: NotificationStore,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    void this.copy().catch((error: unknown) =>
      this.logger.error(`notification.copy.failed ${error instanceof Error ? error.message : 'unknown'}`),
    );
  }

  /** Copies every remaining row; returns how many were newly written to MongoDB. */
  async copy(): Promise<number> {
    const col = await this.store.collection();
    const migrations = col.db.collection<{ _id: string; finishedAt: Date; copied: number; scanned: number }>('migrations');
    if (await migrations.findOne({ _id: COPY_MARKER })) return 0;

    let after: string | undefined;
    let copied = 0;
    let scanned = 0;
    for (;;) {
      const rows = await this.prisma.notification.findMany({
        where: after ? { id: { gt: after } } : {},
        orderBy: { id: 'asc' },
        take: BATCH,
      });
      if (rows.length === 0) break;
      scanned += rows.length;
      after = rows[rows.length - 1]!.id;

      const written = await this.store.insertManyExact(
        rows.map((r) => ({
          id: r.id,
          userId: r.userId,
          type: r.type,
          title: r.title,
          body: r.body,
          actorId: r.actorId,
          entityType: r.entityType,
          entityId: r.entityId,
          eventId: r.eventId,
          data: r.data,
          isRead: r.isRead,
          createdAt: r.createdAt,
          deletedAt: r.deletedAt,
        })),
      );
      copied += written;
      if (rows.length < BATCH) break;
    }

    await migrations.updateOne(
      { _id: COPY_MARKER },
      { $setOnInsert: { finishedAt: new Date(), copied, scanned } },
      { upsert: true },
    );
    this.logger.log(`notification.copy.done scanned=${scanned} copied=${copied}`);
    return copied;
  }
}
