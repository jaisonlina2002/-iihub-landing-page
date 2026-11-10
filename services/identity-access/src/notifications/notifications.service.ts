import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  LIST_MAX,
  type NotificationType,
} from './notifications.constants';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Opaque cursor: base64url of "<epoch ms>|<notification id>", naming the last
 * row of the page just served. The next page asks for rows strictly after it
 * in (created_at DESC, id DESC) - keyset paging, no OFFSET, no count(*).
 */
export function encodeCursor(row: { createdAt: Date; id: string }): string {
  return Buffer.from(`${row.createdAt.getTime()}|${row.id}`, 'utf8').toString('base64url');
}

/** Parses a cursor, or refuses it: garbage is a 400, never a silent first page. */
export function decodeCursor(raw: string): { createdAt: Date; id: string } {
  const text = Buffer.from(raw, 'base64url').toString('utf8');
  const at = text.indexOf('|');
  const ms = at > 0 ? text.slice(0, at) : '';
  const id = at > 0 ? text.slice(at + 1) : '';
  if (!/^\d{1,15}$/.test(ms) || !UUID_RE.test(id)) {
    throw new ForbiddenException('That page cursor is not valid.');
  }
  return { createdAt: new Date(Number(ms)), id };
}

const NOTIFICATION_SELECT = {
  id: true,
  type: true,
  readAt: true,
  createdAt: true,
  actorId: true,
  postId: true,
  applicationId: true,
  actor: { select: { fullName: true, avatarUrl: true } },
  post: { select: { id: true, title: true, postType: true } },
  application: {
    select: { id: true, post: { select: { id: true, title: true } } },
  },
} as const;

/**
 * Notifications: one row per event an individual or org/institution admin
 * should see. Read only by the recipient, newest first, keyset cursor on
 * (created_at DESC, id DESC). The unread badge uses a bounded existence
 * check on the partial index - no count(*) anywhere.
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /**
   * Creates a notification. Silent no-op when the actor is the recipient
   * (you never notify yourself about your own action). Called by the
   * engagement, platform and applications services whenever something
   * happens that someone should know about.
   */
  async create(params: {
    recipientId: string;
    actorId?: string;
    type: NotificationType;
    postId?: string;
    applicationId?: string;
  }) {
    if (params.actorId && params.actorId === params.recipientId) return null;

    const row = await this.prisma.notification.create({
      data: {
        recipientId: params.recipientId,
        actorId: params.actorId,
        type: params.type,
        ...(params.postId ? { postId: params.postId } : {}),
        ...(params.applicationId ? { applicationId: params.applicationId } : {}),
      },
      select: { id: true, type: true, createdAt: true },
    });

    await this.audit.logAction({
      actorId: params.actorId,
      actorType: 'user',
      action: 'notification_create',
      entityType: 'notification',
      entityId: row.id,
    });

    return row;
  }

  /**
   * The recipient's notifications, newest first, capped by LIST_MAX.
   * Keyset cursor on (created_at DESC, id DESC): `hasMore` is true when the
   * server fetched one row beyond the page, so the client knows there is more.
   * No count(*).
   */
  async listForUser(userId: string, { cursor, limit }: { cursor?: string; limit?: number }) {
    const take = Math.min(Math.max(limit ?? LIST_MAX, 1), LIST_MAX);
    const after = cursor === undefined ? null : decodeCursor(cursor);

    const where: Record<string, unknown> = { recipientId: userId };
    if (after) {
      where.AND = [
        {
          OR: [
            { createdAt: { lt: after.createdAt } },
            { createdAt: after.createdAt, id: { lt: after.id } },
          ],
        },
      ];
    }

    const rows = await this.prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      select: NOTIFICATION_SELECT,
    });

    const hasMore = rows.length > take;
    const page = rows.slice(0, take);

    return {
      notifications: page.map((r) => ({
        id: r.id,
        type: r.type,
        read: r.readAt !== null,
        createdAt: r.createdAt,
        actor: r.actor
          ? { name: r.actor.fullName, avatarUrl: r.actor.avatarUrl ?? null }
          : null,
        post: r.post
          ? { id: r.post.id, title: r.post.title, postType: r.post.postType }
          : null,
        application: r.application
          ? {
              id: r.application.id,
              postId: r.application.post.id,
              postTitle: r.application.post.title,
            }
          : null,
      })),
      nextCursor: hasMore ? encodeCursor(page[take - 1]) : null,
    };
  }

  /** True when the recipient has at least one unread notification. Bounded
   *  existence check on the partial index - no count(*), cheap on the hot
   *  path (the bell badge on every page render). */
  async hasUnread(userId: string): Promise<boolean> {
    const row = await this.prisma.notification.findFirst({
      where: { recipientId: userId, readAt: null },
      select: { id: true },
    });
    return row !== null;
  }

  /** Mark one notification as read. 404 when it does not exist or is not
   *  this recipient's - callers never learn about another person's row. */
  async markRead(userId: string, notificationId: string): Promise<{ id: string; read: boolean }> {
    const row = await this.prisma.notification.findFirst({
      where: { id: notificationId, recipientId: userId },
      select: { id: true, readAt: true },
    });
    if (!row) throw new NotFoundException('Notification not found.');

    if (row.readAt === null) {
      await this.prisma.notification.update({
        where: { id: notificationId },
        data: { readAt: new Date() },
      });

      await this.audit.logAction({
        actorId: userId,
        actorType: 'user',
        action: 'notification_read',
        entityType: 'notification',
        entityId: notificationId,
      });
    }

    return { id: notificationId, read: true };
  }

  /** Mark all of the recipient's notifications as read. */
  async markReadAll(userId: string): Promise<{ count: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { recipientId: userId, readAt: null },
      data: { readAt: new Date() },
    });

    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'notification_read_all',
      entityType: 'notification',
      entityId: userId,
    });

    return { count: result.count };
  }
}
