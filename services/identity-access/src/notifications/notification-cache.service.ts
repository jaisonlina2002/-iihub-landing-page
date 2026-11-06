import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationCacheService {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly prisma: PrismaService,
  ) {}

  private countKey(userId: string) {
    return `notif:${userId}:count`;
  }

  private latestKey(userId: string) {
    return `notif:${userId}:latest`;
  }

  async refreshUnreadCount(userId: string): Promise<number> {
    const count = await this.prisma.notification.count({
      where: {
        userId,
        isRead: false,
        deletedAt: null,
      },
    });

    await this.redis.set(this.countKey(userId), String(count), 'EX', 86_400);
    return count;
  }

  async getUnreadCount(userId: string): Promise<number> {
    const cached = await this.redis.get(this.countKey(userId));
    if (cached !== null) {
      return Number(cached);
    }

    return this.refreshUnreadCount(userId);
  }

  async setLatest(userId: string, notification: unknown): Promise<void> {
    const key = this.latestKey(userId);
    await this.redis.lpush(key, JSON.stringify(notification));
    await this.redis.ltrim(key, 0, 4);
    await this.redis.expire(key, 86_400);
  }
}