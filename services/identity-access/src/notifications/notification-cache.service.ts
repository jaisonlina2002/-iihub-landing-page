import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { PrismaService } from '../prisma/prisma.service';

/** KEYS[1] = count key, ARGV[1] = delta. Returns the new count, or -1 when the key is cold. */
const ADJUST_UNREAD = `
local v = redis.call('GET', KEYS[1])
if not v then return -1 end
local n = tonumber(v) + tonumber(ARGV[1])
if n < 0 then n = 0 end
redis.call('SET', KEYS[1], n, 'EX', 86400)
return n
`;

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

  /**
   * Moves the cached unread count by `delta` in one atomic step (never below
   * zero), so a write or a read-mark costs one Redis call, not a COUNT over the
   * user's rows. A cold key falls back to one recount, which also rebuilds it.
   */
  async adjustUnread(userId: string, delta: number): Promise<number> {
    const result = Number(await this.redis.eval(ADJUST_UNREAD, 1, this.countKey(userId), String(delta)));
    return result >= 0 ? result : this.refreshUnreadCount(userId);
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