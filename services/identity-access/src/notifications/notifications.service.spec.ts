import { describe, expect, it, jest, beforeEach } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';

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
  const service = new NotificationsService(prisma, audit as any);

  beforeEach(() => {
    jest.clearAllMocks();
    notification.findFirst.mockResolvedValue(null);
    notification.findMany.mockResolvedValue([]);
    notification.create.mockResolvedValue(notifRow);
    notification.update.mockResolvedValue({ ...notifRow, readAt: new Date() });
    notification.updateMany.mockResolvedValue({ count: 3 });
    audit.logAction.mockResolvedValue(undefined);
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

    it('defaults limit to LIST_MAX', async () => {
      await service.listForUser(USER, {});
      expect(notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 51 }),
      );
    });
  });

  describe('hasUnread', () => {
    it('returns true when there are unread notifications', async () => {
      notification.findFirst.mockResolvedValue({ id: 'n1' });
      const result = await service.hasUnread(USER);
      expect(result).toBe(true);
      expect(notification.findFirst).toHaveBeenCalledWith({
        where: { recipientId: USER, readAt: null },
        select: { id: true },
      });
    });

    it('returns false when there are no unread notifications', async () => {
      notification.findFirst.mockResolvedValue(null);
      const result = await service.hasUnread(USER);
      expect(result).toBe(false);
    });
  });

  describe('markRead', () => {
    it('marks a notification as read and audits it', async () => {
      notification.findFirst.mockResolvedValue({ id: 'n1', readAt: null });
      const result = await service.markRead(USER, 'n1');

      expect(result).toEqual({ id: 'n1', read: true });
      expect(notification.update).toHaveBeenCalledWith({
        where: { id: 'n1' },
        data: { readAt: expect.any(Date) },
      });
      expect(audit.logAction).toHaveBeenCalledWith({
        actorId: USER,
        actorType: 'user',
        action: 'notification_read',
        entityType: 'notification',
        entityId: 'n1',
      });
    });

    it('does not re-audit when already read', async () => {
      notification.findFirst.mockResolvedValue({ id: 'n1', readAt: new Date() });
      await service.markRead(USER, 'n1');
      expect(notification.update).not.toHaveBeenCalled();
      expect(audit.logAction).not.toHaveBeenCalled();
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

    it('rejects invalid cursor', () => {
      expect(() => decodeCursor('not-a-valid-cursor')).toThrow();
      expect(() => decodeCursor('abc|def')).toThrow();
    });
  });
});
