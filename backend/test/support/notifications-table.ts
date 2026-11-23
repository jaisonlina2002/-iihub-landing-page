// Test helper: reads and writes the MongoDB notifications collection with the
// same small filter shapes the suites used against the old PostgreSQL table
// (userId, type, actorId, entityId, `in` lists and OR), so assertions keep
// their meaning. Rows come back in the API's camelCase shape.
import type { Filter } from 'mongodb';

import { type NewNotification, type NotificationDoc, type NotificationStore, toDoc, toView } from '../../apps/notification-service/notifications/notification.store';

type Scalar = string | boolean | null;
type Cond = Scalar | { in: string[] };
interface Where {
  userId?: Cond;
  type?: Cond;
  actorId?: Cond;
  entityId?: Cond;
  eventId?: Cond;
  isRead?: boolean;
  OR?: Where[];
}

const FIELD: Record<Exclude<keyof Where, 'OR'>, keyof NotificationDoc> = {
  userId: 'user_id',
  type: 'type',
  actorId: 'actor_id',
  entityId: 'entity_id',
  eventId: 'event_id',
  isRead: 'read_status',
};

function toFilter(where: Where = {}): Filter<NotificationDoc> {
  const filter: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(where)) {
    if (key === 'OR') {
      filter.$or = (value as Where[]).map(toFilter);
      continue;
    }
    const field = FIELD[key as keyof typeof FIELD];
    if (!field) throw new Error(`notificationsTable: unsupported filter ${key}`);
    filter[field] = value && typeof value === 'object' && 'in' in value ? { $in: value.in } : value;
  }
  return filter as Filter<NotificationDoc>;
}

export function notificationsTable(store: NotificationStore) {
  const col = () => store.collection();
  return {
    async count(args: { where?: Where } = {}) {
      return (await col()).countDocuments(toFilter(args.where));
    },
    async findMany(args: { where?: Where; orderBy?: { createdAt: 'asc' | 'desc' } } = {}) {
      const dir = args.orderBy?.createdAt === 'desc' ? -1 : 1;
      const docs = await (await col()).find(toFilter(args.where)).sort({ created_at: dir, _id: dir }).toArray();
      return docs.map(toView);
    },
    async findFirstOrThrow(args: { where?: Where } = {}) {
      const doc = await (await col()).findOne(toFilter(args.where));
      if (!doc) throw new Error('notificationsTable: no notification matches');
      return toView(doc);
    },
    /** Inserts like the old prisma create: a duplicate (user, event) rejects. */
    async create(args: { data: NewNotification }) {
      const doc = toDoc(args.data);
      await (await col()).insertOne(doc);
      return toView(doc);
    },
    async deleteMany(args: { where?: Where } = {}) {
      const result = await (await col()).deleteMany(toFilter(args.where));
      return { count: result.deletedCount };
    },
  };
}
