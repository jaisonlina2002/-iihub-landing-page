import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type Redis from 'ioredis';

import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { REDIS_CLIENT } from '../redis/redis.constants';
import {
  LIST_DEFAULT,
  LIST_MAX,
  UNREAD_CACHE_PREFIX,
  UNREAD_CACHE_TTL_SECONDS,
  UNREAD_COUNT_CAP,
  type NotificationType,
} from './notifications.constants';

/** The unread badge: a number up to the cap, and whether there are more. */
export interface UnreadCount {
  unreadCount: number;
  more: boolean;
}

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
    throw new BadRequestException('That page cursor is not valid.');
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
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  private unreadKey(userId: string): string {
    return `${UNREAD_CACHE_PREFIX}${userId}`;
  }

  /**
   * Drops the cached unread count after any change. The cache is only an
   * optimisation, so a Redis failure is logged and swallowed: the row is
   * already committed, and the entry expires on its own within the TTL.
   */
  private async forgetUnread(userId: string): Promise<void> {
    try {
      await this.redis.del(this.unreadKey(userId));
    } catch (error) {
      this.logger.warn(`Could not clear the unread cache: ${(error as Error).message}`);
    }
  }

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

    await this.forgetUnread(params.recipientId);
    return row;
  }

  /**
   * The recipient's notifications, newest first: LIST_DEFAULT per page,
   * never more than LIST_MAX. `unread` keeps only unread rows (the Unread
   * tab), served by the partial unread index. Keyset cursor on
   * (created_at DESC, id DESC); one extra row is fetched so `nextCursor` is
   * set only when there is more. No OFFSET, no count(*). An empty cursor is
   * the first page.
   */
  async listForUser(
    userId: string,
    { cursor, limit, unread }: { cursor?: string; limit?: number; unread?: boolean },
  ) {
    const take = Math.min(Math.max(limit ?? LIST_DEFAULT, 1), LIST_MAX);
    const after = cursor ? decodeCursor(cursor) : null;

    const where: Record<string, unknown> = { recipientId: userId };
    if (unread) where.readAt = null;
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

  /**
   * The bell badge (spec §7 unread-count). Counts at most UNREAD_COUNT_CAP + 1
   * rows on the partial unread index, so the work is bounded however many
   * notifications a person has; `more` means "show 99+". Cached in Redis for
   * a short time and cleared on every create / read / read-all, so the badge
   * polled on every page does not reach Postgres each time. A Redis failure
   * falls back to the database rather than failing the request.
   */
  async unreadCount(userId: string): Promise<UnreadCount> {
    const key = this.unreadKey(userId);
    try {
      const cached = await this.redis.get(key);
      if (cached !== null) {
        const n = Number.parseInt(cached, 10);
        if (Number.isFinite(n) && n >= 0) {
          return { unreadCount: Math.min(n, UNREAD_COUNT_CAP), more: n > UNREAD_COUNT_CAP };
        }
      }
    } catch (error) {
      this.logger.warn(`Unread cache unavailable: ${(error as Error).message}`);
    }

    const rows = await this.prisma.notification.findMany({
      where: { recipientId: userId, readAt: null },
      orderBy: { createdAt: 'desc' },
      take: UNREAD_COUNT_CAP + 1,
      select: { id: true },
    });
    const n = rows.length;

    try {
      await this.redis.set(key, String(n), 'EX', UNREAD_CACHE_TTL_SECONDS);
    } catch (error) {
      this.logger.warn(`Could not cache the unread count: ${(error as Error).message}`);
    }

    return { unreadCount: Math.min(n, UNREAD_COUNT_CAP), more: n > UNREAD_COUNT_CAP };
  }

  /**
   * Mark one notification as read (spec §7: owner only, 403 for anyone
   * else). 404 when no such notification exists. Reading an already-read
   * notification is a no-op and is not audited again.
   */
  async markRead(userId: string, notificationId: string): Promise<{ id: string; read: boolean }> {
    const row = await this.prisma.notification.findFirst({
      where: { id: notificationId },
      select: { id: true, readAt: true, recipientId: true },
    });
    if (!row) throw new NotFoundException('Notification not found.');
    if (row.recipientId !== userId) {
      throw new ForbiddenException('You can only change your own notifications.');
    }

    if (row.readAt === null) {
      // The recipient is part of the condition, so the write can only ever
      // touch this person's own row.
      const changed = await this.prisma.notification.updateMany({
        where: { id: notificationId, recipientId: userId, readAt: null },
        data: { readAt: new Date() },
      });
      // Two clicks at once: only the one that actually flipped the row is audited.
      if (changed.count > 0) {
        await this.forgetUnread(userId);
        await this.audit.logAction({
          actorId: userId,
          actorType: 'user',
          action: 'notification_read',
          entityType: 'notification',
          entityId: notificationId,
        });
      }
    }

    return { id: notificationId, read: true };
  }

  /** Mark all of the recipient's notifications as read. */
  async markReadAll(userId: string): Promise<{ count: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { recipientId: userId, readAt: null },
      data: { readAt: new Date() },
    });
    await this.forgetUnread(userId);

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
