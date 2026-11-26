/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { Test, type TestingModule } from '@nestjs/testing';

import { NOTIFICATION_RETENTION_DAYS, NotificationStore } from './notification.store';

const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';
if (!databaseUrl && isCi) throw new Error('the notification store tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * The MongoDB notifications collection on a real server: duplicates refused per
 * person, keyset paging, read state, the unread cap, erasure and the indexes.
 * (The one-time copy from the old PostgreSQL table ran on 11 Nov 2026 and was
 * removed with that table.)
 */
describeDb('NotificationStore (real MongoDB)', () => {
  let module: TestingModule;
  let store: NotificationStore;


  beforeAll(async () => {
    module = await Test.createTestingModule({
      providers: [NotificationStore],
    }).compile();
    await module.init();
    store = module.get(NotificationStore);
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

  it('pages through notifications that share one timestamp, by id, with no gaps or repeats', async () => {
    const user = randomUUID();
    const at = new Date(Date.now() - 5_000);
    // Two older and two newer around a block of five written in the same millisecond.
    await store.insert({ userId: user, type: 'comment', title: 'newer', eventId: randomUUID(), createdAt: new Date(at.getTime() + 1) });
    for (let i = 0; i < 5; i += 1) await store.insert({ userId: user, type: 'comment', title: `same${i}`, eventId: randomUUID(), createdAt: at });
    await store.insert({ userId: user, type: 'comment', title: 'older', eventId: randomUUID(), createdAt: new Date(at.getTime() - 1) });

    const seen: string[] = [];
    let after: { at: Date; id: string } | null = null;
    for (let page = 0; page < 10; page += 1) {
      const rows = await store.list(user, { after, limit: 2 });
      seen.push(...rows.map((r) => r.title));
      if (rows.length < 2) break;
      const last = rows[rows.length - 1]!;
      after = { at: last.createdAt, id: last.id };
    }
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
    expect(seen[0]).toBe('newer');
    expect(seen[6]).toBe('older');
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

  it('lists one type only, unread first, for the announcement banner', async () => {
    const user = randomUUID();
    const seen = await store.insert({ userId: user, type: 'college_announcement', title: 'old', eventId: randomUUID() });
    await store.insert({ userId: user, type: 'college_announcement', title: 'new', eventId: randomUUID() });
    await store.insert({ userId: user, type: 'comment', title: 'other', eventId: randomUUID() });
    await store.markRead(user, seen!.id);

    const rows = await store.list(user, { type: 'college_announcement', unread: true, limit: 10 });
    expect(rows.map((n) => n.title)).toEqual(['new']);
    expect(await store.list(user, { type: 'college_announcement', limit: 10 })).toHaveLength(2);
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
    for (const name of ['user_list', 'user_unread', 'user_type_list', 'actor']) expect(byName.has(name)).toBe(true);
  });
});
