import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';

import { REDIS_CLIENT } from '../redis/redis.constants';
import { RATE_LIMITS } from './rate-limit.constants';

@Injectable()
export class RateLimitService {
  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
  ) {}

  async checkLimit(
    key: string,
    maxAttempts: number,
    windowSeconds: number,
  ): Promise<{
    allowed: boolean;
    retryAfter: number;
    count: number;
  }> {
    const count = await this.redis.incr(key);

    if (count === 1) {
      await this.redis.expire(key, windowSeconds);
    }

    const ttl = await this.redis.ttl(key);

    return {
      allowed: count <= maxAttempts,
      retryAfter: Math.max(ttl, 1),
      count,
    };
  }

  async checkLogin(ip: string) {
    return this.checkLimit(
      `rate:login:${ip}`,
      RATE_LIMITS.LOGIN.maxAttempts,
      RATE_LIMITS.LOGIN.windowSeconds,
    );
  }

  async checkOtp(identifier: string) {
    return this.checkLimit(
      `rate:otp:${identifier}`,
      RATE_LIMITS.OTP.maxAttempts,
      RATE_LIMITS.OTP.windowSeconds,
    );
  }

  async checkRegistration(ip: string) {
    return this.checkLimit(
      `rate:registration:${ip}`,
      RATE_LIMITS.REGISTRATION.maxAttempts,
      RATE_LIMITS.REGISTRATION.windowSeconds,
    );
  }

  async checkDomainStatus(ip: string) {
    return this.checkLimit(
      `rate:domain-status:${ip}`,
      RATE_LIMITS.DOMAIN_STATUS.maxAttempts,
      RATE_LIMITS.DOMAIN_STATUS.windowSeconds,
    );
  }

  async checkOauth(ip: string) {
    return this.checkLimit(
      `rate:oauth:${ip}`,
      RATE_LIMITS.OAUTH.maxAttempts,
      RATE_LIMITS.OAUTH.windowSeconds,
    );
  }

  async checkFailedLogin(identifier: string) {
    return this.checkLimit(
      `rate:failed-login:${identifier}`,
      RATE_LIMITS.FAILED_LOGIN.maxAttempts,
      RATE_LIMITS.FAILED_LOGIN.windowSeconds,
    );
  }

  /** The per-IP ceiling that catches sweeping probes against any route. */
  async checkGlobal(ip: string) {
    return this.checkLimit(
      `rate:global:${ip}`,
      RATE_LIMITS.GLOBAL.maxAttempts,
      RATE_LIMITS.GLOBAL.windowSeconds,
    );
  }
}