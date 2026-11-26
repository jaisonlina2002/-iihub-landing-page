import { randomUUID } from 'node:crypto';

import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { type Collection, type Filter, MongoBulkWriteError, MongoServerError } from 'mongodb';

import { acquireMongo, releaseMongo } from '../../../libs/database/mongo/mongo.client';

/** Notifications are kept 60 days (Sprint 6 baseline), then MongoDB removes them itself. */
export const NOTIFICATION_RETENTION_DAYS = 60;
export const NOTIFICATIONS_COLLECTION = 'notifications';

/**
 * One notification as stored in MongoDB (collection `notifications`).
 *
 * Field names follow IIHub_Database_Schema.xlsx > MongoDB > notifications
 * (user_id, type, payload, read_status, created_at); the rest are what the
 * bell needs to deduplicate, link and erase: event_id, actor_id, entity_type,
 * entity_id, deleted_at. User ids are PostgreSQL user_id values.
 */
export interface NotificationDoc {
  _id: string; // UUID, so ids and paging cursors look exactly as before
  user_id: string;
  type: string;
  payload: { title: string; body: string | null; data: unknown };
  read_status: boolean;
  created_at: Date;
  event_id: string;
  actor_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  deleted_at: Date | null;
}

/** A notification as the API returns it (unchanged from the PostgreSQL version). */
export interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string | null;
  actorId: string | null;
  entityType: string | null;
  entityId: string | null;
  eventId: string;
  data: unknown;
  isRead: boolean;
  deletedAt: Date | null;
  createdAt: Date;
}

export interface NewNotification {
  userId: string;
  type: string;
  title: string;
  body?: string | null;
  actorId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  eventId: string;
  data?: unknown;
  createdAt?: Date;
  isRead?: boolean;
}

const DUPLICATE_KEY = 11000;

export function toView(d: NotificationDoc): Notification {
  return {
    id: d._id,
    userId: d.user_id,
    type: d.type,
    title: d.payload.title,
    body: d.payload.body ?? null,
    actorId: d.actor_id ?? null,
    entityType: d.entity_type ?? null,
    entityId: d.entity_id ?? null,
    eventId: d.event_id,
    data: d.payload.data ?? null,
    isRead: d.read_status,
    deletedAt: d.deleted_at ?? null,
    createdAt: d.created_at,
  };
}

export function toDoc(n: NewNotification & { id?: string }): NotificationDoc {
  return {
    _id: n.id ?? randomUUID(),
    user_id: n.userId,
    type: n.type,
    payload: { title: n.title, body: n.body ?? null, data: n.data ?? null },
    read_status: n.isRead ?? false,
    created_at: n.createdAt ?? new Date(),
    event_id: n.eventId,
    actor_id: n.actorId ?? null,
    entity_type: n.entityType ?? null,
    entity_id: n.entityId ?? null,
    deleted_at: null,
  };
}

/**
 * Every read and write of notifications goes through here, so the rest of the
 * app never knows where they are stored.
 *
 * Indexes (created at start-up; createIndex is a no-op when one exists):
 *   - unique (user_id, event_id): one event never notifies a person twice, also on a
 *     retry; keyed by user so the collection can later be sharded on user_id.
 *   - (user_id, deleted_at, created_at desc, _id desc): the bell list, keyset-paged.
 *   - (user_id, read_status, deleted_at): the unread count.
 *   - (user_id, type, read_status, deleted_at, created_at desc, _id desc): one type,
 *     read or unread, keyset-paged (the announcement banner).
 *   - (actor_id): erasing a person also removes notifications that quote them.
 *   - TTL on created_at (60 days): retention without a sweep job.
 */
@Injectable()
export class NotificationStore implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationStore.name);
  private collectionPromise: Promise<Collection<NotificationDoc>> | null = null;
  private held = false;

  async onModuleInit(): Promise<void> {
    try {
      await this.collection();
    } catch (error) {
      // MongoDB may not be up yet, or may be briefly unreachable. The rest of
      // the API does not depend on it, so the store waits instead of taking
      // the whole service down; `collection()` clears its promise on failure,
      // so the next notification call reconnects.
      this.logger.warn(`Notification store is not ready yet: ${(error as Error).message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.held) return;
    this.held = false;
    this.collectionPromise = null;
    await releaseMongo();
  }

  /** The collection, connected and indexed once per store. */
  collection(): Promise<Collection<NotificationDoc>> {
    if (!this.collectionPromise) {
      this.collectionPromise = (async () => {
        const db = await acquireMongo();
        this.held = true;
        const col = db.collection<NotificationDoc>(NOTIFICATIONS_COLLECTION);
        await col.createIndexes([
          { key: { user_id: 1, event_id: 1 }, name: 'user_event_unique', unique: true },
          { key: { user_id: 1, deleted_at: 1, created_at: -1, _id: -1 }, name: 'user_list' },
          { key: { user_id: 1, read_status: 1, deleted_at: 1 }, name: 'user_unread' },
          {
            key: { user_id: 1, type: 1, read_status: 1, deleted_at: 1, created_at: -1, _id: -1 },
            name: 'user_type_list',
          },
          { key: { actor_id: 1 }, name: 'actor' },
          { key: { created_at: 1 }, name: 'retention_ttl', expireAfterSeconds: NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 },
        ]);
        return col;
      })().catch((error: unknown) => {
        this.collectionPromise = null;
        throw error;
      });
    }
    return this.collectionPromise;
  }

  /** Saves one notification. Null when this person already has this event (a retry or a race). */
  async insert(input: NewNotification): Promise<Notification | null> {
    const doc = toDoc(input);
    try {
      await (await this.collection()).insertOne(doc);
      return toView(doc);
    } catch (error) {
      if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) return null;
      throw error;
    }
  }

  /**
   * Saves many at once (unordered, so one duplicate does not stop the rest).
   * Returns only the ones that were new; a duplicate is skipped, any other
   * failure is raised.
   */
  async insertMany(inputs: NewNotification[]): Promise<Notification[]> {
    if (inputs.length === 0) return [];
    const docs = inputs.map((i) => toDoc(i));
    try {
      await (await this.collection()).insertMany(docs, { ordered: false });
      return docs.map(toView);
    } catch (error) {
      if (!(error instanceof MongoBulkWriteError)) throw error;
      const errors = Array.isArray(error.writeErrors) ? error.writeErrors : [error.writeErrors];
      if (errors.some((e) => e.code !== DUPLICATE_KEY)) throw error;
      const failed = new Set(errors.map((e) => e.index));
      return docs.filter((_, i) => !failed.has(i)).map(toView);
    }
  }

  /** One page of a person's notifications, newest first, after the cursor. */
  async list(
    userId: string,
    opts: { unread?: boolean; type?: string; after?: { at: Date; id: string } | null; limit: number },
  ): Promise<Notification[]> {
    const filter: Filter<NotificationDoc> = { user_id: userId, deleted_at: null };
    if (opts.unread !== undefined) filter.read_status = !opts.unread;
    if (opts.type) filter.type = opts.type;
    if (opts.after) {
      // The top-level bound is what lets the index start at the cursor; with only the
      // $or, MongoDB walked every newer notification first (page 50 read 1,022 documents,
      // 427 ms, at 1M; docs/engineering-baseline.md 8.6). The $or then drops the ties.
      filter.created_at = { $lte: opts.after.at };
      filter.$or = [{ created_at: { $lt: opts.after.at } }, { _id: { $lt: opts.after.id } }];
    }
    const docs = await (await this.collection())
      .find(filter)
      .sort({ created_at: -1, _id: -1 })
      .limit(opts.limit)
      .toArray();
    return docs.map(toView);
  }

  async findById(id: string): Promise<Notification | null> {
    const doc = await (await this.collection()).findOne({ _id: id });
    return doc ? toView(doc) : null;
  }

  async markRead(userId: string, id: string): Promise<void> {
    await (await this.collection()).updateOne({ _id: id, user_id: userId, read_status: false }, { $set: { read_status: true } });
  }

  /** Marks all of a person's unread notifications read; returns how many changed. */
  async markAllRead(userId: string): Promise<number> {
    const result = await (await this.collection()).updateMany(
      { user_id: userId, read_status: false, deleted_at: null },
      { $set: { read_status: true } },
    );
    return result.modifiedCount;
  }

  /** Hides one notification (soft delete, as clearAll). */
  async remove(userId: string, id: string, at: Date = new Date()): Promise<void> {
    await (await this.collection()).updateOne(
      { _id: id, user_id: userId, deleted_at: null },
      { $set: { deleted_at: at, read_status: true } },
    );
  }

  /**
   * "Clear all": hides every notification the person has, read or not. A soft
   * delete (deleted_at), so it is one indexed update per person and the event
   * ids stay taken: a retried event cannot bring a cleared one back. The
   * 60-day TTL removes the documents for good.
   */
  async clearAll(userId: string, at: Date = new Date()): Promise<number> {
    const result = await (await this.collection()).updateMany(
      { user_id: userId, deleted_at: null },
      { $set: { deleted_at: at, read_status: true } },
    );
    return result.modifiedCount;
  }

  /** Unread count, stopping at `cap` (the badge only ever says "99+"). */
  async countUnread(userId: string, cap: number): Promise<number> {
    return (await this.collection()).countDocuments({ user_id: userId, read_status: false, deleted_at: null }, { limit: cap });
  }

  /** Account erasure: what the person received, and what quotes them for others. */
  async deleteForPerson(userId: string): Promise<number> {
    const result = await (await this.collection()).deleteMany({ $or: [{ user_id: userId }, { actor_id: userId }] });
    return result.deletedCount;
  }

  /**
   * Removes notifications older than the cutoff. The TTL index already does this
   * within about a minute of expiry; this is the backstop the retention job runs.
   */
  async purgeOlderThan(cutoff: Date): Promise<number> {
    const result = await (await this.collection()).deleteMany({ created_at: { $lt: cutoff } });
    if (result.deletedCount > 0) this.logger.log(`notification.purge removed=${result.deletedCount}`);
    return result.deletedCount;
  }
}
