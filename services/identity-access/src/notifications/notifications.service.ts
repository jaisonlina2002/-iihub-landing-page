import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import { decodeCursor, encodeCursor } from '../common/keyset-cursor';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationCacheService } from './notification-cache.service';
import { CRITICAL_TYPES, PREFERENCE_FOR_TYPE, type PreferenceKey } from './notification-types';
import { NotificationsGateway } from './notifications.gateway';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { UpdateNotificationPreferencesDto } from './dto/preferences.dto';

/** The person behind a notification, as the bell shows it. */
const ACTOR_SELECT = { id: true, fullName: true, username: true, avatarUrl: true } as const;

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: NotificationCacheService,
    private readonly gateway: NotificationsGateway,
    private readonly audit: AuditService,
  ) {}

  private async getOrCreatePreferences(userId: string) {
    // A read first: almost every call is for someone who already has a row, and
    // a write per notification would be wasted work at scale.
    const existing = await this.prisma.notificationPreference.findUnique({ where: { userId } });
    if (existing) return existing;
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
  }

  /** Critical events always arrive; the rest follow the bell switch and their category switch. */
  private allowed(type: string, preferences: Record<PreferenceKey | 'inApp', boolean>): boolean {
    if (CRITICAL_TYPES.has(type)) return true;
    if (!preferences.inApp) return false;
    const key = (PREFERENCE_FOR_TYPE as Record<string, PreferenceKey | undefined>)[type];
    return key ? preferences[key] : true;
  }

  eventIdFor(...parts: string[]): string {
    const digest = createHash('sha256').update(parts.join(':')).digest();
    const versioned = Buffer.from(digest.subarray(0, 16));
    versioned[6] = (versioned[6] & 0x0f) | 0x40;
    versioned[8] = (versioned[8] & 0x3f) | 0x80;
    const hex = versioned.toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  async write(input: {
    userId: string;
    type: string;
    title: string;
    body?: string;
    actorId?: string;
    entityType?: string;
    entityId?: string;
    eventId: string;
  }) {
    const preferences = await this.getOrCreatePreferences(input.userId);
    if (!this.allowed(input.type, preferences)) return null;

    let notification;
    try {
      notification = await this.prisma.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          title: input.title,
          body: input.body,
          actorId: input.actorId,
          entityType: input.entityType,
          entityId: input.entityId,
          eventId: input.eventId,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return null;
      }
      throw error;
    }

    // One small lookup so the live push can say "Asha commented...", not just "New comment".
    const actor = input.actorId
      ? await this.prisma.user.findUnique({ where: { id: input.actorId }, select: ACTOR_SELECT })
      : null;
    const rich = { ...notification, actor };

    const count = await this.cache.adjustUnread(input.userId, 1);
    await this.cache.setLatest(input.userId, rich);
    this.gateway.emitToUser(input.userId, {
      count,
      latest: rich,
    });

    return notification;
  }

  async list(userId: string, query: ListNotificationsDto) {
    let unread: boolean | undefined;

    if (query.unread === 'true') unread = true;
    if (query.unread === 'false') unread = false;
    if (query.unread !== undefined && unread === undefined) {
      throw new BadRequestException('unread must be "true" or "false"');
    }

    const limit = Math.min(Math.max(Number(query.limit || 20) || 20, 1), 100);
    const after = query.cursor ? decodeCursor(query.cursor) : null;

    // Keyset paging: "older than the last row seen". No OFFSET and no COUNT, so
    // page 1 and page 10,000 cost the same.
    const rows = await this.prisma.notification.findMany({
      where: {
        userId,
        deletedAt: null,
        ...(unread !== undefined ? { isRead: !unread } : {}),
        ...(after
          ? { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      // The actor rides along in the same query (a join on the primary key).
      include: { actor: { select: ACTOR_SELECT } },
    });
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];

    return {
      items,
      nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
      limit,
      // Opening the bell is a deliberate act, so it re-checks the real count.
      unreadCount: await this.cache.refreshUnreadCount(userId),
    };
  }

  async unreadCount(userId: string) {
    return { count: await this.cache.getUnreadCount(userId) };
  }

  async markRead(userId: string, id: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });

    if (!notification || notification.deletedAt) {
      throw new NotFoundException('Notification not found');
    }

    if (notification.userId !== userId) {
      throw new ForbiddenException('Not your notification');
    }

    await this.prisma.notification.updateMany({
      where: { id, userId, isRead: false },
      data: { isRead: true },
    });
    const updated = { ...notification, isRead: true };
    // Reading is a deliberate act, so the badge is recounted from the database:
    // it can never drift, and a repeated click changes nothing.
    const count = await this.cache.refreshUnreadCount(userId);
    this.gateway.emitToUser(userId, { count, latest: updated });
    return updated;
  }

  async markAllRead(userId: string) {
    const { count: marked } = await this.prisma.notification.updateMany({
      where: {
        userId,
        isRead: false,
        deletedAt: null,
      },
      data: { isRead: true },
    });
    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'notification_mark_all_read',
      entityType: 'notification',
      newValue: { marked },
    });

    const count = await this.cache.refreshUnreadCount(userId);
    this.gateway.emitToUser(userId, { count, latest: null });
    return { count };
  }

  async preferences(userId: string) {
    const preference = await this.getOrCreatePreferences(userId);
    return {
      inApp: preference.inApp,
      emailDigest: preference.emailDigest,
      customJobs: preference.customJobs,
      customCity: preference.customCity,
      customCollege: preference.customCollege,
      inAppLikes: preference.inAppLikes,
      inAppComments: preference.inAppComments,
      inAppConnections: preference.inAppConnections,
      inAppFollowing: preference.inAppFollowing,
      inAppWallet: preference.inAppWallet,
      digestHour: preference.digestHour,
    };
  }

  async updatePreferences(
    userId: string,
    dto: UpdateNotificationPreferencesDto,
  ) {
    const before = await this.preferences(userId);
    await this.prisma.notificationPreference.update({
      where: { userId },
      data: dto,
    });
    const after = await this.preferences(userId);
    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'notification_pref_change',
      entityType: 'notification_preferences',
      entityId: userId,
      oldValue: before,
      newValue: after,
    });
    return after;
  }
}
