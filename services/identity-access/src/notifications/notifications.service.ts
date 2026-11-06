import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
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

    const count = await this.cache.refreshUnreadCount(input.userId);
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

    const page = Math.min(Math.max(Number(query.page || 1), 1), 1000);
    const limit = Math.min(
      Math.max(Number(query.limit || query.pageSize || 20), 1),
      100,
    );

    const where = {
      userId,
      deletedAt: null,
      ...(unread !== undefined ? { isRead: !unread } : {}),
    };

    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
      this.cache.getUnreadCount(userId),
    ]);

    return {
      items,
      total,
      page,
      limit,
      unreadCount,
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

    const updated = await this.prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });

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
    return { count: 0 };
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
