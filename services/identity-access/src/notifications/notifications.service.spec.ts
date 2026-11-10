import { describe, expect, it, jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import { Prisma } from '../generated/prisma/client';
import type { AuditService } from '../audit/audit.service';
import { NotificationCacheService } from './notification-cache.service';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';

interface FakeNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body?: string;
  actorId?: string;
  entityType?: string;
  entityId?: string;
  isRead: boolean;
  eventId: string;
  createdAt: Date;
  deletedAt: Date | null;
}

interface FakePreference {
  userId: string;
  inApp: boolean;
  emailDigest: boolean;
  customJobs: boolean;
  customCity: boolean;
  customCollege: boolean;
  inAppLikes: boolean;
  inAppComments: boolean;
  inAppConnections: boolean;
  inAppFollowing: boolean;
  inAppWallet: boolean;
  digestHour: number;
  inAppAlerts: boolean;
  emailWalletTopup: boolean;
  emailWalletSpend: boolean;
}

function setup() {
  const notifications: FakeNotification[] = [];
  const preferences: FakePreference[] = [];

  const prisma = {
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id, firstName: 'Asha', fullName: 'Asha Rao', username: 'asha', avatarUrl: null })),
    },
    notificationPreference: {
      findUnique: jest.fn(async ({ where }: { where: { userId: string } }) => preferences.find((item) => item.userId === where.userId) ?? null),
      findMany: jest.fn(async ({ where }: { where: { userId?: { in?: string[] } } }) => {
        if (!where?.userId?.in) return preferences;
        const set = new Set(where.userId.in);
        return preferences.filter((p) => set.has(p.userId));
      }),
      upsert: jest.fn(async ({ where, create }: { where: { userId: string }; create: Partial<FakePreference> & { userId: string } }) => {
        const existing = preferences.find((item) => item.userId === where.userId);
        if (existing) return existing;
        const preference = {
          inApp: true,
          emailDigest: false,
          customJobs: false,
          customCity: false,
          customCollege: false,
          inAppLikes: true,
          inAppComments: true,
          inAppConnections: true,
          inAppFollowing: true,
          inAppWallet: true,
          digestHour: 9,
          inAppAlerts: true,
          emailWalletTopup: false,
          emailWalletSpend: false,
          ...create,
        };
        preferences.push(preference);
        return preference;
      }),
      update: jest.fn(async ({ where, data }: { where: { userId: string }; data: Partial<FakePreference> }) => {
        const preference = preferences.find((item) => item.userId === where.userId);
        if (!preference) throw new Error('Preference not found');
        return Object.assign(preference, data);
      }),
    },
    notification: {
      create: jest.fn(async ({ data }: { data: Omit<FakeNotification, 'id' | 'isRead' | 'createdAt' | 'deletedAt'> }) => {
        if (notifications.some((item) => item.eventId === data.eventId)) {
          throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
            code: 'P2002',
            clientVersion: 'test',
            meta: { target: ['event_id'] },
          });
        }
        const notification: FakeNotification = {
          id: randomUUID(),
          isRead: false,
          createdAt: new Date(),
          deletedAt: null,
          ...data,
        };
        notifications.push(notification);
        return notification;
      }),
      createMany: jest.fn(async ({ data, skipDuplicates }: { data: Array<Omit<FakeNotification, 'id' | 'isRead' | 'createdAt' | 'deletedAt'>>; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const item of data) {
          if (skipDuplicates && notifications.some((n) => n.eventId === item.eventId)) continue;
          notifications.push({
            id: randomUUID(),
            isRead: false,
            createdAt: new Date(),
            deletedAt: null,
            ...item,
          });
          count += 1;
        }
        return { count };
      }),
      createManyAndReturn: jest.fn(async ({ data, skipDuplicates }: { data: Array<Omit<FakeNotification, 'id' | 'isRead' | 'createdAt' | 'deletedAt'>>; skipDuplicates?: boolean }) => {
        const created: FakeNotification[] = [];
        for (const item of data) {
          if (skipDuplicates && notifications.some((n) => n.eventId === item.eventId)) continue;
          const n: FakeNotification = {
            id: randomUUID(),
            isRead: false,
            createdAt: new Date(),
            deletedAt: null,
            ...item,
          };
          notifications.push(n);
          created.push(n);
        }
        return created;
      }),
      findMany: jest.fn(async ({ where, skip, take }: { where: Record<string, unknown>; _orderBy?: unknown; skip?: number; take?: number }) => {
        return notifications
          .filter((item) => Object.entries(where).every(([key, value]) => {
            if (value === undefined) return true;
            if (key === 'deletedAt' && value === null) return item.deletedAt === null;
            return item[key as keyof FakeNotification] === value;
          }))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(skip ?? 0, (skip ?? 0) + (take ?? notifications.length));
      }),
      count: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return notifications.filter((item) => Object.entries(where).every(([key, value]) => {
          if (value === undefined) return true;
          if (key === 'deletedAt' && value === null) return item.deletedAt === null;
          return item[key as keyof FakeNotification] === value;
        })).length;
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => notifications.find((item) => item.id === where.id) ?? null),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<FakeNotification> }) => {
        const item = notifications.find((notification) => notification.id === where.id);
        if (!item) throw new Error('Notification not found');
        return Object.assign(item, data);
      }),
      updateMany: jest.fn(async ({ where, data }: { where: Record<string, unknown>; data: Partial<FakeNotification> }) => {
        const matching = notifications.filter((item) => Object.entries(where).every(([key, value]) => {
          if (value === undefined) return true;
          if (key === 'deletedAt' && value === null) return item.deletedAt === null;
          return item[key as keyof FakeNotification] === value;
        }));
        for (const item of matching) Object.assign(item, data);
        return { count: matching.length };
      }),
    },
  };

  const cache = {
    adjustUnread: jest.fn(async (userId: string, _delta?: number) =>
      notifications.filter((item) => item.userId === userId && !item.isRead && !item.deletedAt).length,
    ),
    refreshUnreadCount: jest.fn(async (userId: string) =>
      notifications.filter((item) => item.userId === userId && !item.isRead && !item.deletedAt).length,
    ),
    getUnreadCount: jest.fn(async (userId: string) =>
      notifications.filter((item) => item.userId === userId && !item.isRead && !item.deletedAt).length,
    ),
    setLatest: jest.fn(async (_userId: string, _notification: unknown) => undefined),
  };

  const gateway = { emitToUser: jest.fn() };
  const audit = { logAction: jest.fn(async (_input: Record<string, unknown>) => undefined) };
  const outbox = { enqueue: jest.fn(async (_input: Record<string, unknown>) => undefined) };
  const config = { get: jest.fn((k: string) => (k === 'WEB_APP_URL' ? 'http://localhost:3000' : undefined)) };

  const service = new NotificationsService(
    prisma as never,
    cache as unknown as NotificationCacheService,
    gateway as unknown as NotificationsGateway,
    audit as unknown as AuditService,
    outbox as never,
    config as never,
  );

  return { service, prisma, cache, gateway, audit, outbox, config, notifications, preferences };
}

describe('NotificationsService', () => {
  it('creates a notification and emits the unread count', async () => {
    const { service, gateway, notifications } = setup();
    const created = await service.write({
      userId: 'u1',
      type: 'post_liked',
      title: 'Someone liked your post',
      actorId: 'u2',
      entityType: 'post',
      entityId: 'p1',
      eventId: 'event-1',
    });

    expect(created?.id).toBeDefined();
    expect(notifications).toHaveLength(1);
    expect(gateway.emitToUser).toHaveBeenCalledWith('u1', expect.objectContaining({ count: 1 }));
  });

  it('does not duplicate the same event', async () => {
    const { service, notifications } = setup();
    const input = {
      userId: 'u1',
      type: 'post_liked',
      title: 'Someone liked your post',
      eventId: 'event-1',
    };

    await service.write(input);
    await expect(service.write(input)).resolves.toBeNull();
    expect(notifications).toHaveLength(1);
  });

  it('lists only the caller notifications and filters unread', async () => {
    const { service, notifications } = setup();
    notifications.push(
      { id: 'n1', userId: 'u1', type: 'post_liked', title: 'A', isRead: false, eventId: 'e1', createdAt: new Date(2), deletedAt: null },
      { id: 'n2', userId: 'u1', type: 'comment', title: 'B', isRead: true, eventId: 'e2', createdAt: new Date(1), deletedAt: null },
      { id: 'n3', userId: 'u2', type: 'post_liked', title: 'C', isRead: false, eventId: 'e3', createdAt: new Date(3), deletedAt: null },
    );

    const all = await service.list('u1', {});
    const unread = await service.list('u1', { unread: 'true' });

    expect(all.items.map((item) => item.id)).toEqual(['n1', 'n2']);
    expect(all.items).toHaveLength(2);
    expect(all.nextCursor).toBeNull();
    expect(unread.items.map((item) => item.id)).toEqual(['n1']);
  });

  it('refuses to mark another user notification as read', async () => {
    const { service, notifications } = setup();
    notifications.push({ id: 'n1', userId: 'u2', type: 'post_liked', title: 'A', isRead: false, eventId: 'e1', createdAt: new Date(), deletedAt: null });

    await expect(service.markRead('u1', 'n1')).rejects.toThrow('Not your notification');
    expect(notifications[0]?.isRead).toBe(false);
  });

  it('marks only the caller notifications as read', async () => {
    const { service, notifications } = setup();
    notifications.push(
      { id: 'n1', userId: 'u1', type: 'post_liked', title: 'A', isRead: false, eventId: 'e1', createdAt: new Date(), deletedAt: null },
      { id: 'n2', userId: 'u2', type: 'comment', title: 'B', isRead: false, eventId: 'e2', createdAt: new Date(), deletedAt: null },
    );

    await service.markAllRead('u1');
    expect(notifications.find((item) => item.id === 'n1')?.isRead).toBe(true);
    expect(notifications.find((item) => item.id === 'n2')?.isRead).toBe(false);
  });

  it('updates preferences without exposing another user', async () => {
    const { service, preferences } = setup();
    await service.updatePreferences('u1', { emailDigest: true, customJobs: true });
    expect(preferences.find((item) => item.userId === 'u1')).toMatchObject({
      inApp: true,
      emailDigest: true,
      customJobs: true,
      customCity: false,
    });
  });

  it('records an audit row when everything is marked read', async () => {
    const { service, audit, notifications } = setup();
    notifications.push(
      { id: 'n1', userId: 'u1', type: 'post_liked', title: 'A', isRead: false, eventId: 'e1', createdAt: new Date(), deletedAt: null },
    );
    await service.markAllRead('u1');
    expect(audit.logAction).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: 'u1', actorType: 'user', action: 'notification_mark_all_read', newValue: { marked: 1 } }),
    );
  });

  it('audits a preference change with the before and after, and returns the GET shape', async () => {
    const { service, audit } = setup();
    const result = await service.updatePreferences('u1', { customJobs: true });
    expect(result).toEqual({ inApp: true, emailDigest: false, customJobs: true, customCity: false, customCollege: false, inAppLikes: true, inAppComments: true, inAppConnections: true, inAppFollowing: true, inAppWallet: true, digestHour: 9, inAppAlerts: true, emailWalletTopup: false, emailWalletSpend: false, accountSecurityInApp: true, accountSecurityEmail: true });
    expect(audit.logAction).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'u1',
        action: 'notification_pref_change',
        oldValue: expect.objectContaining({ customJobs: false }),
        newValue: expect.objectContaining({ customJobs: true }),
      }),
    );
  });

  it('hands out a cursor when more rows remain, and never counts rows to page', async () => {
    const { service, prisma, notifications } = setup();
    for (let i = 0; i < 3; i += 1) {
      notifications.push({ id: randomUUID(), userId: 'u1', type: 'comment', title: 'T' + i, isRead: false, eventId: 'e' + i, createdAt: new Date(Date.now() - i * 1000), deletedAt: null });
    }
    const page = await service.list('u1', { limit: '2' });
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toEqual(expect.any(String));
    expect(prisma.notification.count).not.toHaveBeenCalled();
  });

  it('adds one in Redis for a new notification, and recounts from the database when read', async () => {
    const { service, cache, notifications } = setup();
    const created = await service.write({ userId: 'u1', type: 'comment', title: 'T', eventId: 'ev-1' });
    expect(cache.adjustUnread).toHaveBeenCalledWith('u1', 1);
    expect(cache.refreshUnreadCount).not.toHaveBeenCalled();

    cache.adjustUnread.mockClear();
    await service.markRead('u1', created!.id);
    expect(cache.refreshUnreadCount).toHaveBeenCalledWith('u1');
    expect(cache.adjustUnread).not.toHaveBeenCalled();

    await service.markRead('u1', created!.id); // already read: same real count, no drift
    expect(notifications).toHaveLength(1);
    expect(await service.unreadCount('u1')).toEqual({ count: 0 });
  });

  it('repairs a wrong cached number when the bell is opened or everything is marked read', async () => {
    const { service, cache, notifications } = setup();
    notifications.push({ id: 'n1', userId: 'u1', type: 'comment', title: 'T', isRead: false, eventId: 'e1', createdAt: new Date(), deletedAt: null });
    cache.getUnreadCount.mockResolvedValue(5); // a drifted cache

    const page = await service.list('u1', {});
    expect(page.unreadCount).toBe(1); // the database wins

    expect((await service.markAllRead('u1')).count).toBe(0);
  });

  describe('writeMany', () => {
    it('bulk writes notifications skipping duplicates, respecting preferences, and updating the bell', async () => {
      const { service, preferences, prisma, cache, gateway } = setup();
      preferences.push(
        { userId: 'u1', inApp: true, emailDigest: false, customJobs: false, customCity: false, customCollege: false, inAppLikes: true, inAppComments: true, inAppConnections: true, inAppFollowing: true, inAppWallet: true, digestHour: 9, inAppAlerts: true, emailWalletTopup: false, emailWalletSpend: false },
        { userId: 'u2', inApp: false, emailDigest: false, customJobs: false, customCity: false, customCollege: false, inAppLikes: true, inAppComments: true, inAppConnections: true, inAppFollowing: true, inAppWallet: true, digestHour: 9, inAppAlerts: true, emailWalletTopup: false, emailWalletSpend: false },
      );

      const count = await service.writeMany([
        { userId: 'u1', type: 'post_published', title: 'Post 1', eventId: 'ev-1' },
        { userId: 'u2', type: 'post_published', title: 'Post 2', eventId: 'ev-2' },
        { userId: 'u3', type: 'post_published', title: 'Post 3', eventId: 'ev-3' }, // no pref row => defaults to allowed
      ]);

      expect(prisma.notification.createManyAndReturn).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ userId: 'u1', eventId: 'ev-1' }),
          expect.objectContaining({ userId: 'u3', eventId: 'ev-3' }),
        ]),
        skipDuplicates: true,
      });
      expect(count).toBe(2);

      // Bell updated for each person written
      expect(cache.adjustUnread).toHaveBeenCalledWith('u1', 1);
      expect(cache.adjustUnread).toHaveBeenCalledWith('u3', 1);
      expect(cache.adjustUnread).not.toHaveBeenCalledWith('u2', expect.anything());
      expect(cache.setLatest).toHaveBeenCalledWith('u1', expect.objectContaining({ title: 'Post 1' }));
      expect(cache.setLatest).toHaveBeenCalledWith('u3', expect.objectContaining({ title: 'Post 3' }));
      expect(gateway.emitToUser).toHaveBeenCalledWith('u1', expect.objectContaining({ count: expect.any(Number) }));
      expect(gateway.emitToUser).toHaveBeenCalledWith('u3', expect.objectContaining({ count: expect.any(Number) }));

      // A second run writes and pushes nothing
      cache.adjustUnread.mockClear();
      cache.setLatest.mockClear();
      gateway.emitToUser.mockClear();
      const count2 = await service.writeMany([
        { userId: 'u1', type: 'post_published', title: 'Post 1', eventId: 'ev-1' },
        { userId: 'u3', type: 'post_published', title: 'Post 3', eventId: 'ev-3' },
      ]);
      expect(count2).toBe(0);
      expect(cache.adjustUnread).not.toHaveBeenCalled();
      expect(cache.setLatest).not.toHaveBeenCalled();
      expect(gateway.emitToUser).not.toHaveBeenCalled();
    });

    it('routes critical types through write so immediate emails are queued', async () => {
      const { service, outbox } = setup();
      const count = await service.writeMany([
        { userId: 'u1', type: 'security_alert', title: 'Password changed', eventId: 'crit-1' },
        { userId: 'u1', type: 'post_published', title: 'Post 1', eventId: 'norm-1' },
      ]);
      expect(count).toBe(2);
      expect(outbox.enqueue).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'u1',
          kind: 'critical',
          dedupeKey: expect.stringContaining('critical:'),
        }),
      );
    });

    it('still counts rows when Redis fails during bell cache update', async () => {
      const { service, cache } = setup();
      cache.adjustUnread.mockRejectedValueOnce(new Error('Redis connection lost'));

      const count = await service.writeMany([
        { userId: 'u1', type: 'post_published', title: 'Post Redis Fail', eventId: 'fail-1' },
      ]);
      expect(count).toBe(1);
    });

    it('returns 0 when given empty input', async () => {
      const { service } = setup();
      const count = await service.writeMany([]);
      expect(count).toBe(0);
    });
  });

  describe('what reaches the bell', () => {
    const write = (service: ReturnType<typeof setup>['service'], type: string, n = 1) =>
      service.write({ userId: 'u1', type, title: 'T', eventId: `${type}-${n}` });

    it('drops only the kind of activity that was switched off', async () => {
      const { service } = setup();
      await service.updatePreferences('u1', { inAppLikes: false });

      expect(await write(service, 'post_liked')).toBeNull();
      expect(await write(service, 'comment')).not.toBeNull();
      expect(await write(service, 'connection_request')).not.toBeNull();
    });

    it('maps mentions to comments and the three connection events to connections', async () => {
      const { service } = setup();
      await service.updatePreferences('u1', { inAppComments: false, inAppConnections: false });

      expect(await write(service, 'mention')).toBeNull();
      expect(await write(service, 'connection_accepted')).toBeNull();
      expect(await write(service, 'connection_declined')).toBeNull();
      expect(await write(service, 'wallet_change')).not.toBeNull();
    });

    it('stops everything but Account & Security when the bell is off', async () => {
      const { service } = setup();
      await service.updatePreferences('u1', { inApp: false });

      expect(await write(service, 'comment')).toBeNull();
      expect(await write(service, 'system_announcement')).toBeNull();
      expect(await write(service, 'application_accepted')).toBeNull(); // not Account & Security: it follows the person's choice
      expect(await write(service, 'verification_rejected')).not.toBeNull();
      expect(await write(service, 'security_alert')).not.toBeNull();
    });

    it('never lets Account & Security be switched off by the bell or by a category', async () => {
      const { service } = setup();
      await service.updatePreferences('u1', { inApp: false, inAppComments: false, inAppLikes: false, inAppWallet: false });
      expect(await write(service, 'verification_approved')).not.toBeNull();
      expect(await write(service, 'security_alert')).not.toBeNull();
    });

    it('lets the person switch alert matches off in the notification centre, and on again', async () => {
      const { service } = setup();
      await service.updatePreferences('u1', { inAppAlerts: false });
      expect(await write(service, 'custom_match')).toBeNull();
      expect(await write(service, 'comment')).not.toBeNull();
      await service.updatePreferences('u1', { inAppAlerts: true });
      expect(await write(service, 'custom_match', 2)).not.toBeNull();
    });

    it('does not force on the other categories: each follows its own switch, and the master switch', async () => {
      const { service } = setup();
      await service.updatePreferences('u1', { inAppLikes: false, inAppWallet: false });
      expect(await write(service, 'post_liked')).toBeNull();
      expect(await write(service, 'wallet_change')).toBeNull();
      expect(await write(service, 'comment')).not.toBeNull();
    });

    it('reads an existing preference row without writing one', async () => {
      const { service, prisma } = setup();
      await service.preferences('u1'); // creates it
      prisma.notificationPreference.upsert.mockClear();
      await write(service, 'comment', 7);
      expect(prisma.notificationPreference.upsert).not.toHaveBeenCalled();
    });
  });

  it('defaults the digest to 9 AM with nothing in it, and saves the hour and the choices', async () => {
    const { service } = setup();
    expect(await service.preferences('u1')).toMatchObject({ digestHour: 9, emailDigest: false });

    const saved = await service.updatePreferences('u1', { digestHour: 18, emailDigest: true });
    expect(saved).toMatchObject({ digestHour: 18, emailDigest: true });
  });

  describe('Account & Security cannot be turned off', () => {
    it('says so, and stores nothing, when someone tries to turn either channel off', async () => {
      const { Equals } = await import('class-validator');
      void Equals;
      const { validate } = await import('class-validator');
      const { plainToInstance } = await import('class-transformer');
      const { UpdateNotificationPreferencesDto } = await import('./dto/preferences.dto');

      for (const body of [{ accountSecurityInApp: false }, { accountSecurityEmail: false }]) {
        const errors = await validate(plainToInstance(UpdateNotificationPreferencesDto, body));
        expect(errors).toHaveLength(1);
        expect(Object.values(errors[0]!.constraints ?? {})[0]).toMatch(/cannot be turned off/);
      }
      expect(await validate(plainToInstance(UpdateNotificationPreferencesDto, { accountSecurityInApp: true, accountSecurityEmail: true }))).toHaveLength(0);
    });

    it('always reports both channels as on, and never saves them', async () => {
      const { service, prisma } = setup();
      const saved = await service.updatePreferences('u1', { accountSecurityInApp: true, accountSecurityEmail: true, inAppLikes: false });
      expect(saved).toMatchObject({ accountSecurityInApp: true, accountSecurityEmail: true, inAppLikes: false });
      const call = prisma.notificationPreference.update.mock.calls.at(-1)![0] as { data: Record<string, unknown> };
      expect(call.data).toEqual({ inAppLikes: false });
    });
  });

  describe('wallet emails', () => {
    const wallet = (service: ReturnType<typeof setup>['service'], kind: 'topup' | 'spend', n: number) =>
      service.notifyWallet({ userId: 'u1', kind, amount: kind === 'topup' ? 5 : -1, title: kind === 'topup' ? 'Credits added' : 'Credits spent', eventId: `w-${kind}-${n}` });
    const withOutbox = () => {
      const base = setup();
      const queued: { kind: string; dedupeKey: string }[] = [];
      const outbox = { enqueue: jest.fn(async (mail: { kind: string; dedupeKey: string }) => (queued.push(mail), 'id')) };
      const config = { get: (key: string, fallback?: string) => (key === 'WEB_APP_URL' ? 'https://app.test' : fallback) };
      const service = new NotificationsService(base.prisma as never, base.cache as never, base.gateway as never, base.audit as never, outbox as never, config as never);
      return { ...base, service, queued };
    };

    it('emails nothing until a wallet email is turned on (they are off by default), but still shows both in the bell', async () => {
      const { service, queued, notifications } = withOutbox();
      await wallet(service, 'topup', 1);
      await wallet(service, 'spend', 1);
      expect(queued).toEqual([]);
      expect(notifications.filter((n) => n.type === 'wallet_change')).toHaveLength(2);
    });

    it('emails a top-up only when the top-up email is on, independently of the spend email', async () => {
      const { service, queued } = withOutbox();
      await service.updatePreferences('u1', { emailWalletTopup: true });
      await wallet(service, 'topup', 1);
      await wallet(service, 'spend', 1);
      expect(queued.map((q) => q.dedupeKey)).toEqual(['wallet:w-topup-1']);
    });

    it('emails a spend only when the spend email is on, independently of the top-up email', async () => {
      const { service, queued } = withOutbox();
      await service.updatePreferences('u1', { emailWalletSpend: true });
      await wallet(service, 'topup', 1);
      await wallet(service, 'spend', 1);
      expect(queued.map((q) => q.dedupeKey)).toEqual(['wallet:w-spend-1']);
      expect(queued[0]).toMatchObject({ kind: 'wallet' });
    });

    it('still emails when the wallet is hidden from the bell, because the two choices are separate', async () => {
      const { service, queued, notifications } = withOutbox();
      await service.updatePreferences('u1', { inAppWallet: false, emailWalletSpend: true });
      await wallet(service, 'spend', 2);
      expect(notifications.filter((n) => n.type === 'wallet_change')).toHaveLength(0);
      expect(queued).toHaveLength(1);
    });
  });
});
