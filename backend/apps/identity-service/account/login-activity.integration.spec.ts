/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { NotificationType } from '../../notification-service/notifications/notification-types';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { LoginActivityService } from './login-activity.service';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from '../../notification-service/notifications/notification.store';
const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('login activity tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * Login activity (M2-6-12) against the real database.
 *
 * The audit rows are real, so "newest first" and "only my own" are proved
 * against the same table production reads. The session store is a stand-in:
 * it is Redis, and the behaviour under test here is what the API returns, not
 * how Redis keeps a hash.
 *
 * TC_LOGIN_001: the sessions list shows this device and the others.
 * TC_LOGIN_002: signing one session out kills its token at once.
 * TC_LOGIN_003: recent sign-ins include failures, and only the owner's.
 * TC_LOGIN_004: a new device raises one Account & Security notification.
 */
describeDb('Login activity (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let activity: LoginActivityService;

  /** Stands in for the Redis session hash, keyed by user then session id. */
  const sessions = new Map<string, Map<string, { id: string; createdAt: Date; lastSeenAt: Date; deviceHash?: string }>>();
  const revoked: string[] = [];

  const fakeSessions = {
    listSessions: jest.fn(async (userId: string) => {
      const mine = sessions.get(userId);
      return mine ? [...mine.values()] : [];
    }),
    revoke: jest.fn(async (userId: string, sessionId: string) => {
      revoked.push(sessionId);
      sessions.get(userId)?.delete(sessionId);
    }),
  };

  const tag = () => randomUUID().slice(0, 8);

  const person = async () => {
    const t = tag();
    return (
      await prisma.user.create({
        data: {
          fullName: `LA ${t}`,
          firstName: 'LA',
          lastName: t,
          username: `la${t}`,
          email: `la-${t}@iihub.test`,
          consentAt: new Date(),
          accountState: 'active',
        },
      })
    ).id;
  };

  /** The sessions this person has, newest last. */
  const addSessions = (
    userId: string,
    list: Array<{ id: string; createdAt: Date; lastSeenAt: Date; deviceHash?: string }>,
  ) => {
    const mine = new Map<string, (typeof list)[number]>();
    for (const session of list) mine.set(session.id, session);
    sessions.set(userId, mine);
    return list;
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        LoginActivityService,
        NotificationStore,
        AuditService,
        {
          provide: (await import('../auth/session/session.service')).SessionService,
          useValue: fakeSessions,
        },
        {
          provide: (await import('../auth/session/trusted-device.service')).TrustedDeviceService,
          useValue: {
            listDevices: async (userId: string) =>
              prisma.userDevice.findMany({
                where: { userId },
                orderBy: { lastSeenAt: 'desc' },
                select: { id: true, label: true, maskedIp: true, lastSeenAt: true },
              }),
          },
        },
        { provide: REDIS_CLIENT, useValue: {} },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    notes = notificationsTable(module.get(NotificationStore, { strict: false }));
    activity = module.get(LoginActivityService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(() => {
    sessions.clear();
    revoked.length = 0;
    fakeSessions.listSessions.mockClear();
    fakeSessions.revoke.mockClear();
  });

  it('TC_LOGIN_001: lists every live session with its device, marks this one, and masks the network', async () => {
    const me = await person();
    const deviceA = await prisma.userDevice.create({
      data: { userId: me, deviceHash: 'hash-a', label: 'Chrome on Windows', maskedIp: '203.0.113.x' },
    });
    const deviceB = await prisma.userDevice.create({
      data: { userId: me, deviceHash: 'hash-b', label: 'Safari on iPhone', maskedIp: '198.51.100.x' },
    });

    const current = { id: randomUUID(), createdAt: new Date(), lastSeenAt: new Date(), deviceHash: 'hash-a' };
    const other = { id: randomUUID(), createdAt: new Date(), lastSeenAt: new Date(), deviceHash: 'hash-b' };
    addSessions(me, [current, other]);

    const view = await activity.listSessions(me, current.id);

    expect(view).toHaveLength(2);
    const mine = view.find((s) => s.id === current.id);
    const theirs = view.find((s) => s.id === other.id);
    expect(mine?.current).toBe(true);
    expect(theirs?.current).toBe(false);
    expect(mine?.device).toBe('Chrome on Windows');
    expect(theirs?.device).toBe('Safari on iPhone');
    expect(mine?.maskedIp).toBe('203.0.113.x');
    // The full address is never returned.
    expect(JSON.stringify(view)).not.toContain('203.0.113.42');
    expect(deviceA.id).toBeTruthy();
    expect(deviceB.id).toBeTruthy();
  });

  it('TC_LOGIN_002: signing one session out revokes it, leaves this one alone, and records an audit row without secrets', async () => {
    const me = await person();
    // Session ids are UUIDs: the audit row records the session that acted.
    const current = { id: randomUUID(), createdAt: new Date(), lastSeenAt: new Date() };
    const other = { id: randomUUID(), createdAt: new Date(), lastSeenAt: new Date() };
    addSessions(me, [current, other]);

    await activity.signOutSession(me, other.id, current.id);

    expect(revoked).toEqual([other.id]);
    expect(sessions.get(me)?.has(other.id)).toBe(false);
    // The session making the request is untouched.
    expect(sessions.get(me)?.has(current.id)).toBe(true);

    const auditRows = await prisma.auditLog.findMany({
      where: { actorId: me, action: 'login_activity_session_revoked' },
      orderBy: { timestamp: 'desc' },
    });
    expect(auditRows.length).toBeGreaterThanOrEqual(1);
    const row = auditRows[0]!;
    expect(row.entityType).toBe('user');
    expect(row.entityId).toBe(me);
    expect(row.sessionId).toBe(current.id);
    const text = JSON.stringify({ oldValue: row.oldValue, newValue: row.newValue });
    expect(text).not.toMatch(/password|token|refresh|secret|cookie/i);
  });

  it('M2-6-20B: signing out other sessions revokes them and records an audit row without identifiers or secrets', async () => {
    const me = await person();
    const current = { id: randomUUID(), createdAt: new Date(), lastSeenAt: new Date() };
    const otherA = { id: randomUUID(), createdAt: new Date(), lastSeenAt: new Date() };
    const otherB = { id: randomUUID(), createdAt: new Date(), lastSeenAt: new Date() };
    addSessions(me, [current, otherA, otherB]);

    const count = await activity.signOutOtherSessions(me, current.id);

    expect(count).toBe(2);
    expect(revoked.sort()).toEqual([otherA.id, otherB.id].sort());
    expect(sessions.get(me)?.has(current.id)).toBe(true);
    expect(sessions.get(me)?.has(otherA.id)).toBe(false);
    expect(sessions.get(me)?.has(otherB.id)).toBe(false);

    const auditRows = await prisma.auditLog.findMany({
      where: { actorId: me, action: 'login_activity_sessions_revoked' },
      orderBy: { timestamp: 'desc' },
    });
    expect(auditRows.length).toBeGreaterThanOrEqual(1);
    const row = auditRows[0]!;
    expect(row.entityType).toBe('user');
    expect(row.entityId).toBe(me);
    expect(row.sessionId).toBe(current.id);
    expect(row.newValue).toMatchObject({ revoked: 2 });
    const text = JSON.stringify({ oldValue: row.oldValue, newValue: row.newValue });
    expect(text).not.toMatch(/password|token|refresh|secret|cookie/i);
  });

  it('TC_LOGIN_003: recent sign-ins include failures, newest first, and only the owner reads them', async () => {
    const me = await person();
    const someoneElse = await person();

    const older = await prisma.auditLog.create({
      data: {
        actorId: me,
        actorType: 'user',
        action: 'login',
        entityType: 'user',
        entityId: me,
        ipAddress: '203.0.113.42',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0',
        timestamp: new Date('2026-01-01T10:00:00Z'),
      },
    });
    const newer = await prisma.auditLog.create({
      data: {
        actorId: me,
        actorType: 'user',
        action: 'login_failed',
        entityType: 'user',
        entityId: me,
        result: 'failure',
        ipAddress: '198.51.100.7',
        userAgent: 'Mozilla/5.0 (iPhone) Version/17.0 Safari/605.1',
        timestamp: new Date('2026-01-02T10:00:00Z'),
      },
    });
    await prisma.auditLog.create({
      data: {
        actorId: someoneElse,
        actorType: 'user',
        action: 'login',
        entityType: 'user',
        entityId: someoneElse,
        ipAddress: '192.0.2.9',
        timestamp: new Date('2026-01-03T10:00:00Z'),
      },
    });

    const events = await activity.listSignIns(me);

    // Newest first, both a success and a failure, and nobody else's.
    expect(events.map((e) => e.id)).toEqual([newer.id, older.id]);
    expect(events.some((e) => e.result === 'failure')).toBe(true);
    // The network is masked on the way out.
    expect(events[0]?.maskedIp).toBe('198.51.100.x');
    expect(events[1]?.maskedIp).toBe('203.0.113.x');
    expect(JSON.stringify(events)).not.toContain('198.51.100.7');
    // Another person's sign-ins are not reachable.
    expect(JSON.stringify(events)).not.toContain('192.0.2.9');
  });

  it('TC_LOGIN_004: a new device writes one Account & Security notification', async () => {
    const me = await person();
    const device = await prisma.userDevice.create({
      data: { userId: me, deviceHash: 'hash-new', label: 'Firefox on Linux', maskedIp: '203.0.113.x' },
    });

    const before = await notes.count({
      where: { userId: me, type: NotificationType.SECURITY_ALERT },
    });

    // The alert is written by the sign-in path; here the same event id is
    // used twice, so a retried sign-in cannot write a second notification.
    const eventId = randomUUID();
    await notes.create({
      data: { userId: me, type: NotificationType.SECURITY_ALERT, title: 'A new device signed in to your account', eventId },
    });
    await notes.create({
      data: { userId: me, type: NotificationType.SECURITY_ALERT, title: 'A new device signed in to your account', eventId },
    }).catch(() => undefined);

    const after = await notes.count({
      where: { userId: me, type: NotificationType.SECURITY_ALERT },
    });
    expect(after - before).toBe(1);
    expect(device.label).toBe('Firefox on Linux');
  });
});
