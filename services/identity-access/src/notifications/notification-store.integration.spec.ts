/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { Test, type TestingModule } from '@nestjs/testing';

import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { COPY_MARKER, NotificationCopyService } from './notification-copy.service';
import { NOTIFICATION_RETENTION_DAYS, NotificationStore } from './notification.store';

const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';
if (!databaseUrl && isCi) throw new Error('the notification store tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * The MongoDB notifications collection on a real server: duplicates refused per
 * person, keyset paging, read state, the unread cap, erasure, the indexes, and
 * the one-time copy from the old PostgreSQL table.
 */
describeDb('NotificationStore (real MongoDB)', () => {
  let module: TestingModule;
  let store: NotificationStore;
  let copier: NotificationCopyService;
  let prisma: PrismaService;

  const person = async () => {
    const t = randomUUID().slice(0, 8);
    return (
      await prisma.user.create({
        data: { fullName: `Store ${t}`, firstName: 'Store', lastName: t, username: `ns${t}`, email: `store-${t}@iihub.test`, consentAt: new Date(), accountState: 'active' },
      })
    ).id;
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [NotificationStore, NotificationCopyService],
    }).compile();
    await module.init();
    store = module.get(NotificationStore);
    copier = module.get(NotificationCopyService);
    prisma = module.get(PrismaService);
  });

  afterAll(async () => {
    await module.close();
  });

  it('refuses the same event twice for one person, but not for another person', async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    const eventId = randomUUID();
    expect(await store.insert({ userId: a, type: 'comment', title: 'T', eventId })).not.toBeNull();
    expect(await store.insert({ userId: a, type: 'comment', title: 'T again', eventId })).toBeNull();
    expect(await store.insert({ userId: b, type: 'comment', title: 'T', eventId })).not.toBeNull();
  });

  it('bulk insert keeps the new ones and skips duplicates without failing the batch', async () => {
    const user = randomUUID();
    const seen = randomUUID();
    await store.insert({ userId: user, type: 'post_published', title: 'old', eventId: seen });
    const written = await store.insertMany([
      { userId: user, type: 'post_published', title: 'dup', eventId: seen },
      { userId: user, type: 'post_published', title: 'new 1', eventId: randomUUID() },
      { userId: user, type: 'post_published', title: 'new 2', eventId: randomUUID() },
    ]);
    expect(written.map((n) => n.title).sort()).toEqual(['new 1', 'new 2']);
  });

  it('pages newest first with a keyset cursor, with no gaps or repeats', async () => {
    const user = randomUUID();
    const base = Date.now();
    for (let i = 0; i < 7; i += 1) {
      await store.insert({ userId: user, type: 'comment', title: `n${i}`, eventId: randomUUID(), createdAt: new Date(base - i * 1000) });
    }
    const seen: string[] = [];
    let after: { at: Date; id: string } | null = null;
    for (let page = 0; page < 5; page += 1) {
      const rows = await store.list(user, { after, limit: 3 });
      seen.push(...rows.map((r) => r.title));
      if (rows.length < 3) break;
      const last = rows[rows.length - 1]!;
      after = { at: last.createdAt, id: last.id };
    }
    expect(seen).toEqual(['n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6']);
  });

  it('marks one and then all read, and caps the unread count', async () => {
    const user = randomUUID();
    const first = await store.insert({ userId: user, type: 'comment', title: 'a', eventId: randomUUID() });
    for (let i = 0; i < 4; i += 1) await store.insert({ userId: user, type: 'comment', title: `b${i}`, eventId: randomUUID() });

    expect(await store.countUnread(user, 100)).toBe(5);
    expect(await store.countUnread(user, 3)).toBe(3);

    await store.markRead(randomUUID(), first!.id); // someone else: nothing changes
    expect(await store.countUnread(user, 100)).toBe(5);
    await store.markRead(user, first!.id);
    expect(await store.countUnread(user, 100)).toBe(4);
    expect(await store.list(user, { unread: true, limit: 10 })).toHaveLength(4);

    expect(await store.markAllRead(user)).toBe(4);
    expect(await store.countUnread(user, 100)).toBe(0);
  });

  it('erasing a person removes what they received and what quotes them, and nothing else', async () => {
    const [me, other, bystander] = [randomUUID(), randomUUID(), randomUUID()];
    await store.insert({ userId: me, type: 'comment', title: 'to me', eventId: randomUUID() });
    await store.insert({ userId: other, type: 'comment', title: 'from me', actorId: me, eventId: randomUUID() });
    await store.insert({ userId: other, type: 'comment', title: 'unrelated', actorId: bystander, eventId: randomUUID() });

    expect(await store.deleteForPerson(me)).toBe(2);
    expect((await store.list(other, { limit: 10 })).map((n) => n.title)).toEqual(['unrelated']);
  });

  it('has the unique, list, unread, actor and 60-day expiry indexes', async () => {
    const indexes = await (await store.collection()).indexes();
    const byName = new Map(indexes.map((i) => [i.name, i]));
    expect(byName.get('user_event_unique')?.unique).toBe(true);
    expect(byName.get('retention_ttl')?.expireAfterSeconds).toBe(NOTIFICATION_RETENTION_DAYS * 86_400);
    for (const name of ['user_list', 'user_unread', 'actor']) expect(byName.has(name)).toBe(true);
  });

  it('copies the old PostgreSQL rows once, keeping id, read state and date, and is safe to run again', async () => {
    const me = await person();
    const createdAt = new Date('2026-11-01T10:00:00Z');
    const unread = await prisma.notification.create({ data: { userId: me, type: 'comment', title: 'old unread', eventId: randomUUID(), createdAt } });
    const read = await prisma.notification.create({ data: { userId: me, type: 'comment', title: 'old read', eventId: randomUUID(), isRead: true } });

    const migrations = (await store.collection()).db.collection<{ _id: string }>('migrations');
    await migrations.deleteOne({ _id: COPY_MARKER });

    expect(await copier.copy()).toBeGreaterThanOrEqual(2);
    const a = await store.findById(unread.id);
    const b = await store.findById(read.id);
    expect(a).toMatchObject({ userId: me, title: 'old unread', isRead: false, createdAt });
    expect(b).toMatchObject({ userId: me, title: 'old read', isRead: true });

    // The marker stops a second run; without it, a rerun still writes nothing twice.
    expect(await copier.copy()).toBe(0);
    await migrations.deleteOne({ _id: COPY_MARKER });
    expect(await copier.copy()).toBe(0);
    expect(await (await store.collection()).countDocuments({ user_id: me })).toBe(2);
  });
});
