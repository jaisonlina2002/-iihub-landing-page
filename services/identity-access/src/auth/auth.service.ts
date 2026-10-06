import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';

import { REDIS_CLIENT } from '../redis/redis.constants';
import { RATE_LIMITS } from '../rate-limit/rate-limit.constants';

@Injectable()
export class AuthService {
  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
  ) {}

  async recordFailedLogin(identifier: string) {
    const key = `rate:failed-login:${identifier}`;

    const count = await this.redis.incr(key);

    if (count === 1) {
      await this.redis.expire(key, RATE_LIMITS.FAILED_LOGIN.windowSeconds);
    }

    const ttl = await this.redis.ttl(key);

    return {
      locked: count >= RATE_LIMITS.FAILED_LOGIN.maxAttempts,
      count,
      retryAfter: Math.max(ttl, 1),
    };
  }

  async isLoginLocked(identifier: string) {
    const key = `rate:failed-login:${identifier}`;

    const count = await this.redis.get(key);

    if (!count) {
      return {
        locked: false,
        retryAfter: 0,
      };
    }

    const retryAfter = await this.redis.ttl(key);

    return {
      locked: Number(count) >= RATE_LIMITS.FAILED_LOGIN.maxAttempts,
      retryAfter: Math.max(retryAfter, 1),
    };
  }
}