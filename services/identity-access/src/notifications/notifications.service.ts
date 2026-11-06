import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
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
  ) {}

  private async getOrCreatePreferences(userId: string) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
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
    await this.prisma.notification.updateMany({
      where: {
        userId,
        isRead: false,
        deletedAt: null,
      },
      data: { isRead: true },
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
    await this.getOrCreatePreferences(userId);
    return this.prisma.notificationPreference.update({
      where: { userId },
      data: dto,
    });
  }
}
