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
}

function setup() {
  const notifications: FakeNotification[] = [];
  const preferences: FakePreference[] = [];

  const prisma = {
    notificationPreference: {
      upsert: jest.fn(async ({ where, create }: { where: { userId: string }; create: Partial<FakePreference> & { userId: string } }) => {
        const existing = preferences.find((item) => item.userId === where.userId);
        if (existing) return existing;
        const preference = {
          inApp: true,
          emailDigest: false,
          customJobs: false,
          customCity: false,
          customCollege: false,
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
    setLatest: jest.fn(async () => undefined),
  };

  const gateway = { emitToUser: jest.fn() };
  const audit = { logAction: jest.fn(async (_input: Record<string, unknown>) => undefined) };

  const service = new NotificationsService(
    prisma as never,
    cache as unknown as NotificationCacheService,
    gateway as unknown as NotificationsGateway,
    audit as unknown as AuditService,
  );

  return { service, prisma, cache, gateway, audit, notifications, preferences };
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
    expect(result).toEqual({ inApp: true, emailDigest: false, customJobs: true, customCity: false, customCollege: false });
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

  it('moves the unread counter with one adjustment, and only for a row that was unread', async () => {
    const { service, cache, notifications } = setup();
    const created = await service.write({ userId: 'u1', type: 'comment', title: 'T', eventId: 'ev-1' });
    expect(cache.adjustUnread).toHaveBeenCalledWith('u1', 1);
    expect(cache.refreshUnreadCount).not.toHaveBeenCalled();

    cache.adjustUnread.mockClear();
    await service.markRead('u1', created!.id);
    expect(cache.adjustUnread).toHaveBeenCalledWith('u1', -1);

    cache.adjustUnread.mockClear();
    await service.markRead('u1', created!.id); // already read
    expect(cache.adjustUnread).not.toHaveBeenCalled();
    expect(notifications).toHaveLength(1);
  });
});
