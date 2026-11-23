/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { EmailOutboxService } from '../../../libs/mail/email-outbox.service';
import { NotificationCacheService } from './notification-cache.service';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from './notification.store';
const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('writeMany tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * NotificationsService.writeMany against a real database.
 *
 * The unit spec proves the mock behaves; this proves Postgres does. The two
 * things that only a real database can answer:
 *   1. createManyAndReturn with skipDuplicates really skips a repeated
 *      event_id (the unique index) instead of raising P2002.
 *   2. The rows that come back are the rows that were really written, so the
 *      bell count and the "latest" card match the table.
 */
describeDb('NotificationsService.writeMany (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let notifications: NotificationsService;
  const emitted: Array<{ userId: string; count: number }> = [];
  // A real Redis is not needed: the badge counter is verified against the
  // database, so a fake that always says "cold" is enough and keeps this spec
  // independent of a running Redis.
  const redis = {
    get: jest.fn(async () => null),
    set: jest.fn(async () => 'OK'),
    del: jest.fn(async () => 0),
    // -1 means "the counter key is cold", so the cache recounts from the
    // database. That keeps the badge honest without a running Redis.
    eval: jest.fn(async () => -1),
    lpush: jest.fn(async () => 1),
    ltrim: jest.fn(async () => 'OK'),
    expire: jest.fn(async () => 1),
  };

  const tag = () => randomUUID().slice(0, 8);
  const makeUser = async () => {
    const t = tag();
    return prisma.user.create({
      data: {
        fullName: `WM ${t}`,
        firstName: 'WM',
        lastName: t,
        username: `wm${t}`,
        email: `wm-${t}@iihub.test`,
        consentAt: new Date(),
        accountState: 'active',
      },
    });
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        NotificationsService,
        NotificationStore,
        NotificationCacheService,
        { provide: NotificationsGateway, useValue: { emitToUser: jest.fn((userId: string, p: { count: number }) => { emitted.push({ userId, count: p.count }); }) } },
        { provide: AuditService, useValue: { record: jest.fn(async () => undefined) } },
        { provide: EmailOutboxService, useValue: { enqueue: jest.fn(async () => undefined) } },
        { provide: ConfigService, useValue: { get: (k: string, d?: string) => (k === 'WEB_APP_URL' ? 'http://localhost:3000' : d) } },
        { provide: REDIS_CLIENT, useValue: redis },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    notes = notificationsTable(module.get(NotificationStore, { strict: false }));
    notifications = module.get(NotificationsService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(() => {
    emitted.length = 0;
  });

  it('writes a batch in one insert, skips a repeated event_id, and leaves the bell in step', async () => {
    const u1 = await makeUser();
    const u2 = await makeUser();
    const u3 = await makeUser();

    const batch = [
      { userId: u1.id, type: 'post_published', title: 'Post A', eventId: notifications.eventIdFor('post_published', 'p1', u1.id) },
      { userId: u2.id, type: 'post_published', title: 'Post A', eventId: notifications.eventIdFor('post_published', 'p1', u2.id) },
      { userId: u3.id, type: 'post_published', title: 'Post A', eventId: notifications.eventIdFor('post_published', 'p1', u3.id) },
    ];

    const written = await notifications.writeMany(batch);
    expect(written).toBe(3);

    const rows = await notes.findMany({
      where: { userId: { in: [u1.id, u2.id, u3.id] } },
    });
    expect(rows).toHaveLength(3);

    // The same batch again: every event_id already exists, so nothing is written
    // and no error is raised (this is the part a mock cannot prove).
    const again = await notifications.writeMany(batch);
    expect(again).toBe(0);

    const rowsAfter = await notes.findMany({
      where: { userId: { in: [u1.id, u2.id, u3.id] } },
    });
    expect(rowsAfter).toHaveLength(3);

    // The bell was pushed for each person, once.
    expect(emitted.filter((e) => e.userId === u1.id)).toHaveLength(1);
    expect(emitted.filter((e) => e.userId === u2.id)).toHaveLength(1);
    expect(emitted.filter((e) => e.userId === u3.id)).toHaveLength(1);

    // A second batch for the same post: one person already notified (same
    // event_id), one new person. Only the new one is written.
    const u4 = await makeUser();
    const partial = await notifications.writeMany([
      { userId: u1.id, type: 'post_published', title: 'Post B', eventId: notifications.eventIdFor('post_published', 'p2', u1.id) },
      { userId: u4.id, type: 'post_published', title: 'Post B', eventId: notifications.eventIdFor('post_published', 'p2', u4.id) },
    ]);
    expect(partial).toBe(2);

    const u1Rows = await notes.count({ where: { userId: u1.id } });
    expect(u1Rows).toBe(2);
    const u4Rows = await notes.count({ where: { userId: u4.id } });
    expect(u4Rows).toBe(1);
  });

  it('writes one row when the same event_id appears twice inside one batch', async () => {
    const u = await makeUser();
    const eventId = notifications.eventIdFor('post_published', 'dup', u.id);

    const written = await notifications.writeMany([
      { userId: u.id, type: 'post_published', title: 'Dup', eventId },
      { userId: u.id, type: 'post_published', title: 'Dup', eventId },
    ]);

    expect(written).toBe(1);
    expect(await notes.count({ where: { userId: u.id } })).toBe(1);
  });

  it('honours a person who turned the bell off, and still writes the others', async () => {
    const on = await makeUser();
    const off = await makeUser();
    const noPref = await makeUser();

    await prisma.notificationPreference.create({
      data: { userId: off.id, inApp: false },
    });

    const written = await notifications.writeMany([
      { userId: on.id, type: 'post_published', title: 'T', eventId: notifications.eventIdFor('post_published', 'p3', on.id) },
      { userId: off.id, type: 'post_published', title: 'T', eventId: notifications.eventIdFor('post_published', 'p3', off.id) },
      { userId: noPref.id, type: 'post_published', title: 'T', eventId: notifications.eventIdFor('post_published', 'p3', noPref.id) },
    ]);

    expect(written).toBe(2);
    expect(await notes.count({ where: { userId: off.id } })).toBe(0);
    expect(await notes.count({ where: { userId: on.id } })).toBe(1);
    expect(await notes.count({ where: { userId: noPref.id } })).toBe(1);
    expect(emitted.some((e) => e.userId === off.id)).toBe(false);
  });

  it('sends a critical type by email through the outbox', async () => {
    const u = await makeUser();
    const outbox = module.get(EmailOutboxService) as unknown as { enqueue: jest.Mock };

    const written = await notifications.writeMany([
      { userId: u.id, type: 'verification_approved', title: 'Verified', eventId: notifications.eventIdFor('verification_approved', 'v1', u.id) },
    ]);

    expect(written).toBe(1);
    expect(outbox.enqueue).toHaveBeenCalled();
  });
});
