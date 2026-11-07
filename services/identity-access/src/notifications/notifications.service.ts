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
import { NotificationsGateway } from './notifications.gateway';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { UpdateNotificationPreferencesDto } from './dto/preferences.dto';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: NotificationCacheService,
    private readonly gateway: NotificationsGateway,
    private readonly audit: AuditService,
  ) {}

  private async getOrCreatePreferences(userId: string) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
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
    if (!preferences.inApp) return null;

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

    const count = await this.cache.adjustUnread(input.userId, 1);
    await this.cache.setLatest(input.userId, notification);
    this.gateway.emitToUser(input.userId, {
      count,
      latest: notification,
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
    });
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];

    return {
      items,
      nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
      limit,
      unreadCount: await this.cache.getUnreadCount(userId),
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

    // Only a row that was unread moves the counter, so a repeated click
    // cannot drive it down twice.
    const { count: changed } = await this.prisma.notification.updateMany({
      where: { id, userId, isRead: false },
      data: { isRead: true },
    });
    const updated = { ...notification, isRead: true };
    const count =
      changed > 0
        ? await this.cache.adjustUnread(userId, -1)
        : await this.cache.getUnreadCount(userId);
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

    const count = marked > 0 ? await this.cache.adjustUnread(userId, -marked) : await this.cache.getUnreadCount(userId);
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
