// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, expect, it, jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../test/support/integration-gates';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { SessionService } from '../auth/session/session.service';
import { OTP_PROVIDER } from '../otp/otp.constants';
import type { OtpProvider } from '../otp/otp-provider.interface';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { RedisModule } from '../redis/redis.module';
import { NotificationsModule } from './notifications.module';
import { NotificationsService } from './notifications.service';

/**
 * Notification CRUD API over real HTTP (Postgres + Redis), against the
 * Sprint 6 spec §7 / §10 and the backend side of TC_NOTIF_001-012: unread
 * count, paging and isolation between people, the Unread filter, owner-only
 * mark-read (403), mark-all limited to the caller, audit rows, the 30/min
 * list limit, and the old route names still answering for the web bell.
 */
const describeStack = describeWithDatabaseAndRedis('Notification CRUD API over HTTP (Postgres + Redis)');

const noOpOtp: OtpProvider = {
  name: 'noop-otp',
  sendEmail: jest.fn(async () => undefined),
  sendSms: jest.fn(async () => undefined),
};

interface Person {
  userId: string;
  token: string;
}

interface ListBody {
  notifications: { id: string; type: string; read: boolean; createdAt: string; actor: { name: string } | null }[];
  nextCursor: string | null;
}

describeStack('Notification CRUD API over HTTP (Postgres + Redis)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;
  let sessions: SessionService;
  let notifications: NotificationsService;
  const userIds: string[] = [];
  let suffix: string;

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'notifications-integration-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        NotificationsModule,
      ],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(noOpOtp)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(REDIS_CLIENT);
    sessions = app.get(SessionService);
    notifications = app.get(NotificationsService);
    suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  }, 60000);

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { recipientId: { in: userIds } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => undefined);
    await redis.quit();
    await app.close();
  }, 60000);

  const api = () => request(app.getHttpServer());
  const bearer = (person: Person) => ({ authorization: `Bearer ${person.token}` });

  let counter = 0;
  const person = async (accountType = 'individual'): Promise<Person> => {
    counter += 1;
    const key = `n${counter}${suffix}`;
    const user = await prisma.user.create({
      data: {
        fullName: `Notify Person ${counter}`,
        firstName: 'Notify',
        email: `${key}@notif.test`,
        username: `${key}.np`,
        consentAt: new Date(),
        accountType,
        accountState: 'active',
        emailVerified: true,
      },
      select: { id: true },
    });
    userIds.push(user.id);
    const session = await sessions.createSession(user.id);
    return { userId: user.id, token: session.accessToken };
  };

  /** Writes `n` like-notifications for `to` from `from`, oldest first, through the real writer. */
  const notify = async (to: Person, from: Person, n: number) => {
    for (let i = 0; i < n; i += 1) {
      await notifications.create({ recipientId: to.userId, actorId: from.userId, type: 'like' });
    }
  };

  it('refuses every route without a session (401)', async () => {
    await api().get('/api/notifications').expect(401);
    await api().get('/api/notifications/unread-count').expect(401);
    await api().put(`/api/notifications/${randomUUID()}/read`).expect(401);
    await api().post('/api/notifications/mark-all-read').expect(401);
  });

  it('TC_NOTIF_001: the unread count goes up as notifications arrive', async () => {
    const me = await person();
    const other = await person();

    expect((await api().get('/api/notifications/unread-count').set(bearer(me)).expect(200)).body).toEqual({
      unreadCount: 0,
      more: false,
    });

    await notify(me, other, 3);

    // The cached 0 from the call above must not survive the new rows.
    expect((await api().get('/api/notifications/unread-count').set(bearer(me)).expect(200)).body).toEqual({
      unreadCount: 3,
      more: false,
    });
  });

  it('does not notify a person about their own action', async () => {
    const me = await person();
    await notify(me, me, 1);
    expect((await api().get('/api/notifications/unread-count').set(bearer(me)).expect(200)).body.unreadCount).toBe(0);
  });

  it('TC_NOTIF_002: pages 20 at a time, newest first, and never shows another person\'s rows', async () => {
    const me = await person();
    const neighbour = await person();
    const actor = await person();
    await notify(me, actor, 25);
    await notify(neighbour, actor, 4);

    // An empty cursor is the first page (the web bell sends one).
    const first = (await api().get('/api/notifications?cursor=').set(bearer(me)).expect(200)).body as ListBody;
    expect(first.notifications).toHaveLength(20);
    expect(first.nextCursor).toEqual(expect.any(String));

    const second = (
      await api()
        .get(`/api/notifications?cursor=${encodeURIComponent(first.nextCursor as string)}`)
        .set(bearer(me))
        .expect(200)
    ).body as ListBody;
    expect(second.notifications).toHaveLength(5);
    expect(second.nextCursor).toBeNull();

    const all = [...first.notifications, ...second.notifications];
    expect(new Set(all.map((n) => n.id)).size).toBe(25);
    const times = all.map((n) => Date.parse(n.createdAt));
    expect([...times].sort((a, b) => b - a)).toEqual(times);

    const theirs = await prisma.notification.findMany({ where: { recipientId: neighbour.userId }, select: { id: true } });
    for (const row of theirs) expect(all.map((n) => n.id)).not.toContain(row.id);
  });

  it('filters to unread rows for the Unread tab', async () => {
    const me = await person();
    const actor = await person();
    await notify(me, actor, 3);
    const [newest] = ((await api().get('/api/notifications').set(bearer(me)).expect(200)).body as ListBody).notifications;
    await api().put(`/api/notifications/${newest.id}/read`).set(bearer(me)).expect(200);

    const unread = (await api().get('/api/notifications?unread=true').set(bearer(me)).expect(200)).body as ListBody;
    expect(unread.notifications).toHaveLength(2);
    expect(unread.notifications.every((n) => !n.read)).toBe(true);
  });

  it('rejects a bad cursor, limit or filter with 400', async () => {
    const me = await person();
    await api().get('/api/notifications?cursor=not-a-cursor').set(bearer(me)).expect(400);
    await api().get('/api/notifications?limit=51').set(bearer(me)).expect(400);
    await api().get('/api/notifications?unread=yes').set(bearer(me)).expect(400);
    await api().get('/api/notifications?recipientId=someone').set(bearer(me)).expect(400);
  });

  it('marks the owner\'s notification read once, and audits it', async () => {
    const me = await person();
    const actor = await person();
    await notify(me, actor, 1);
    const [row] = ((await api().get('/api/notifications').set(bearer(me)).expect(200)).body as ListBody).notifications;

    expect((await api().put(`/api/notifications/${row.id}/read`).set(bearer(me)).expect(200)).body).toEqual({
      id: row.id,
      read: true,
    });
    await api().put(`/api/notifications/${row.id}/read`).set(bearer(me)).expect(200);

    const audits = await prisma.auditLog.findMany({
      where: { actorId: me.userId, action: 'notification_read', entityId: row.id },
    });
    expect(audits).toHaveLength(1);
    expect((await api().get('/api/notifications/unread-count').set(bearer(me)).expect(200)).body.unreadCount).toBe(0);
  });

  it('refuses to mark someone else\'s notification (403) and leaves it unread', async () => {
    const owner = await person();
    const intruder = await person();
    const actor = await person();
    await notify(owner, actor, 1);
    const row = await prisma.notification.findFirstOrThrow({ where: { recipientId: owner.userId }, select: { id: true } });

    await api().put(`/api/notifications/${row.id}/read`).set(bearer(intruder)).expect(403);
    await api().post(`/api/notifications/${row.id}/read`).set(bearer(intruder)).expect(403);

    const after = await prisma.notification.findUniqueOrThrow({ where: { id: row.id }, select: { readAt: true } });
    expect(after.readAt).toBeNull();
  });

  it('answers 404 for a missing notification and 400 for a malformed id', async () => {
    const me = await person();
    await api().put(`/api/notifications/${randomUUID()}/read`).set(bearer(me)).expect(404);
    await api().put('/api/notifications/not-a-uuid/read').set(bearer(me)).expect(400);
  });

  it('TC_NOTIF_003: mark-all-read changes only the caller\'s rows', async () => {
    const me = await person();
    const neighbour = await person();
    const actor = await person();
    await notify(me, actor, 2);
    await notify(neighbour, actor, 2);

    expect((await api().post('/api/notifications/mark-all-read').set(bearer(me)).expect(200)).body).toEqual({ count: 2 });

    expect((await api().get('/api/notifications/unread-count').set(bearer(me)).expect(200)).body.unreadCount).toBe(0);
    expect((await api().get('/api/notifications/unread-count').set(bearer(neighbour)).expect(200)).body.unreadCount).toBe(2);
    expect(
      await prisma.auditLog.count({ where: { actorId: me.userId, action: 'notification_read_all' } }),
    ).toBe(1);
  });

  it('keeps the old route names working for the current web bell', async () => {
    const me = await person();
    const actor = await person();
    await notify(me, actor, 2);

    expect((await api().get('/api/notifications/has-unread').set(bearer(me)).expect(200)).body).toEqual({
      unreadCount: 2,
      more: false,
    });
    const [row] = ((await api().get('/api/notifications').set(bearer(me)).expect(200)).body as ListBody).notifications;
    await api().post(`/api/notifications/${row.id}/read`).set(bearer(me)).expect(200);
    expect((await api().post('/api/notifications/read-all').set(bearer(me)).expect(200)).body).toEqual({ count: 1 });
  });

  it('limits listing to 30 a minute per person, with Retry-After (429)', async () => {
    const me = await person();
    const other = await person();
    for (let i = 0; i < 30; i += 1) {
      await api().get('/api/notifications').set(bearer(me)).expect(200);
    }
    const refused = await api().get('/api/notifications').set(bearer(me)).expect(429);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);

    // The bucket is per person: someone else on the same IP is unaffected,
    // and the badge route is not part of the list bucket.
    await api().get('/api/notifications').set(bearer(other)).expect(200);
    await api().get('/api/notifications/unread-count').set(bearer(me)).expect(200);
  }, 60000);
});
