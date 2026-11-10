import { describe, expect, it, jest, beforeEach } from '@jest/globals';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { NotificationsService, decodeCursor, encodeCursor } from './notifications.service';

type Fn = (...args: any[]) => any;
const fn = () => jest.fn<Fn>();

const USER = 'usr-1';
const ACTOR = 'usr-2';
const POST = 'post-1';

const notifRow = {
  id: 'n1',
  type: 'like',
  readAt: null,
  createdAt: new Date('2026-11-06T10:00:00.000Z'),
  actorId: ACTOR,
  postId: POST,
  applicationId: null,
  actor: { fullName: 'Asha Rao', avatarUrl: null },
  post: { id: POST, title: 'My post', postType: 'hackathon' },
  application: null,
};

describe('NotificationsService', () => {
  const notification = {
    findFirst: fn(),
    findMany: fn(),
    create: fn(),
    update: fn(),
    updateMany: fn(),
  };

  const prisma = { notification } as any;
  const audit = { logAction: fn() };
  const redis = { get: fn(), set: fn(), del: fn() };
  const service = new NotificationsService(prisma, audit as any, redis as any);

  beforeEach(() => {
    jest.clearAllMocks();
    notification.findFirst.mockResolvedValue(null);
    notification.findMany.mockResolvedValue([]);
    notification.create.mockResolvedValue(notifRow);
    notification.update.mockResolvedValue({ ...notifRow, readAt: new Date() });
    notification.updateMany.mockResolvedValue({ count: 3 });
    audit.logAction.mockResolvedValue(undefined);
    redis.get.mockResolvedValue(null);
    redis.set.mockResolvedValue('OK');
    redis.del.mockResolvedValue(1);
  });

  describe('create', () => {
    it('creates a notification and audits it', async () => {
      const result = await service.create({
        recipientId: USER,
        actorId: ACTOR,
        type: 'like',
        postId: POST,
      });

      expect(result!.id).toBe('n1');
      expect(result!.type).toBe('like');
      expect(result!.createdAt).toBe(notifRow.createdAt);
      expect(notification.create).toHaveBeenCalledWith({
        data: {
          recipientId: USER,
          actorId: ACTOR,
          type: 'like',
          postId: POST,
        },
        select: { id: true, type: true, createdAt: true },
      });
      expect(audit.logAction).toHaveBeenCalledWith({
        actorId: ACTOR,
        actorType: 'user',
        action: 'notification_create',
        entityType: 'notification',
        entityId: 'n1',
      });
    });

    it('does not notify when actor equals recipient', async () => {
      await service.create({
        recipientId: USER,
        actorId: USER,
        type: 'like',
        postId: POST,
      });
      expect(notification.create).not.toHaveBeenCalled();
    });
  });

  describe('listForUser', () => {
    it('returns notifications newest first with cursor', async () => {
      const rows = [notifRow, { ...notifRow, id: 'n2', createdAt: new Date('2026-11-05T10:00:00.000Z') }];
      notification.findMany.mockResolvedValue(rows);

      const result = await service.listForUser(USER, { limit: 50 });

      expect(result.notifications).toHaveLength(2);
      expect(result.notifications[0].id).toBe('n1');
      expect(result.notifications[0].read).toBe(false);
      expect(result.notifications[0].actor).toEqual({ name: 'Asha Rao', avatarUrl: null });
      expect(result.notifications[0].post).toEqual({ id: POST, title: 'My post', postType: 'hackathon' });
      expect(result.nextCursor).toBeNull();
    });

    it('uses keyset cursor when provided', async () => {
      const cursor = encodeCursor({ createdAt: new Date('2026-11-05T10:00:00.000Z'), id: '39d1d7a0-7f6d-4a5c-b0a0-9d6f1b7f3f12' });
      notification.findMany.mockResolvedValue([notifRow]);

      const result = await service.listForUser(USER, { cursor, limit: 1 });

      expect(notification.findMany).toHaveBeenCalledWith({
        where: {
          recipientId: USER,
          AND: [
            {
              OR: [
                { createdAt: { lt: new Date('2026-11-05T10:00:00.000Z') } },
                { createdAt: new Date('2026-11-05T10:00:00.000Z'), id: { lt: '39d1d7a0-7f6d-4a5c-b0a0-9d6f1b7f3f12' } },
              ],
            },
          ],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 2,
        select: expect.any(Object),
      });
      expect(result.notifications).toHaveLength(1);
      expect(result.nextCursor).toBeNull();
    });

    it('caps limit at LIST_MAX', async () => {
      await service.listForUser(USER, { limit: 999 });
      expect(notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 51 }),
      );
    });

    it('defaults to 20 per page (spec §9)', async () => {
      await service.listForUser(USER, {});
      expect(notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 21 }),
      );
    });

    it('treats an empty cursor as the first page, not an error', async () => {
      await service.listForUser(USER, { cursor: '' });
      expect(notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { recipientId: USER } }),
      );
    });

    it('keeps only unread rows for the Unread tab', async () => {
      await service.listForUser(USER, { unread: true });
      expect(notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { recipientId: USER, readAt: null } }),
      );
    });

    it('sets nextCursor from the last row when there is another page', async () => {
      const rows = [notifRow, { ...notifRow, id: '39d1d7a0-7f6d-4a5c-b0a0-9d6f1b7f3f13' }];
      notification.findMany.mockResolvedValue(rows);
      const result = await service.listForUser(USER, { limit: 1 });
      expect(result.notifications).toHaveLength(1);
      expect(result.nextCursor).toBe(encodeCursor(notifRow));
    });
  });

  describe('unreadCount', () => {
    it('counts at most 100 unread rows on the partial index and caches the result', async () => {
      notification.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
      const result = await service.unreadCount(USER);

      expect(result).toEqual({ unreadCount: 2, more: false });
      expect(notification.findMany).toHaveBeenCalledWith({
        where: { recipientId: USER, readAt: null },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: { id: true },
      });
      expect(redis.set).toHaveBeenCalledWith(`notif:unread:${USER}`, '2', 'EX', 30);
    });

    it('reports 99 and "more" beyond the cap', async () => {
      notification.findMany.mockResolvedValue(Array.from({ length: 100 }, (_, i) => ({ id: `n${i}` })));
      expect(await service.unreadCount(USER)).toEqual({ unreadCount: 99, more: true });
    });

    it('serves a cached count without touching Postgres', async () => {
      redis.get.mockResolvedValue('4');
      expect(await service.unreadCount(USER)).toEqual({ unreadCount: 4, more: false });
      expect(notification.findMany).not.toHaveBeenCalled();
    });

    it('falls back to Postgres when Redis is down', async () => {
      redis.get.mockRejectedValue(new Error('down'));
      redis.set.mockRejectedValue(new Error('down'));
      notification.findMany.mockResolvedValue([{ id: 'a' }]);
      expect(await service.unreadCount(USER)).toEqual({ unreadCount: 1, more: false });
    });
  });

  describe('markRead', () => {
    it("marks the owner's notification read, clears the cached count and audits it", async () => {
      notification.findFirst.mockResolvedValue({ id: 'n1', readAt: null, recipientId: USER });
      notification.updateMany.mockResolvedValue({ count: 1 });
      const result = await service.markRead(USER, 'n1');

      expect(result).toEqual({ id: 'n1', read: true });
      expect(notification.updateMany).toHaveBeenCalledWith({
        where: { id: 'n1', recipientId: USER, readAt: null },
        data: { readAt: expect.any(Date) },
      });
      expect(redis.del).toHaveBeenCalledWith(`notif:unread:${USER}`);
      expect(audit.logAction).toHaveBeenCalledWith({
        actorId: USER,
        actorType: 'user',
        action: 'notification_read',
        entityType: 'notification',
        entityId: 'n1',
      });
    });

    it('does not re-audit when already read', async () => {
      notification.findFirst.mockResolvedValue({ id: 'n1', readAt: new Date(), recipientId: USER });
      await service.markRead(USER, 'n1');
      expect(notification.updateMany).not.toHaveBeenCalled();
      expect(audit.logAction).not.toHaveBeenCalled();
    });

    it('audits only once when two requests race', async () => {
      notification.findFirst.mockResolvedValue({ id: 'n1', readAt: null, recipientId: USER });
      notification.updateMany.mockResolvedValue({ count: 0 });
      await service.markRead(USER, 'n1');
      expect(audit.logAction).not.toHaveBeenCalled();
    });

    it("refuses someone else's notification with 403 and changes nothing", async () => {
      notification.findFirst.mockResolvedValue({ id: 'n1', readAt: null, recipientId: ACTOR });
      await expect(service.markRead(USER, 'n1')).rejects.toBeInstanceOf(ForbiddenException);
      expect(notification.updateMany).not.toHaveBeenCalled();
    });

    it('throws 404 when notification does not exist', async () => {
      notification.findFirst.mockResolvedValue(null);
      await expect(service.markRead(USER, 'n1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('markReadAll', () => {
    it('marks all notifications as read and audits it', async () => {
      notification.updateMany.mockResolvedValue({ count: 3 });
      const result = await service.markReadAll(USER);

      expect(result).toEqual({ count: 3 });
      expect(notification.updateMany).toHaveBeenCalledWith({
        where: { recipientId: USER, readAt: null },
        data: { readAt: expect.any(Date) },
      });
      expect(audit.logAction).toHaveBeenCalledWith({
        actorId: USER,
        actorType: 'user',
        action: 'notification_read_all',
        entityType: 'notification',
        entityId: USER,
      });
      expect(redis.del).toHaveBeenCalledWith(`notif:unread:${USER}`);
    });
  });

  describe('cursor encoding', () => {
    it('encodes and decodes a cursor', () => {
      const createdAt = new Date('2026-11-06T10:00:00.000Z');
      const id = '39d1d7a0-7f6d-4a5c-b0a0-9d6f1b7f3f11';
      const cursor = encodeCursor({ createdAt, id });
      const decoded = decodeCursor(cursor);
      expect(decoded.createdAt.getTime()).toBe(createdAt.getTime());
      expect(decoded.id).toBe(id);
    });

    it('rejects an invalid cursor with 400', () => {
      expect(() => decodeCursor('not-a-valid-cursor')).toThrow(BadRequestException);
      expect(() => decodeCursor('abc|def')).toThrow(BadRequestException);
    });
  });
});
