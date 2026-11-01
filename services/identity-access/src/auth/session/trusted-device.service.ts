import { createHash, randomBytes } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';

import { REDIS_CLIENT } from '../../redis/redis.constants';
import { TRUSTED_DEVICE_LIFETIME_SECONDS } from './session.constants';

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
const deviceKey = (userId: string, hash: string): string => `trusted:${userId}:${hash}`;

/**
 * "Remember this device". After a correct emailed code on a ticked sign-in the
 * browser gets a random token in an httpOnly cookie; only its hash is kept
 * here, in Redis, with the 30-day expiry as the key's own TTL. A later sign-in
 * with the right PASSWORD and that cookie skips the emailed code.
 *
 * Losing a key (a Redis flush, an expiry, a password change) only means the
 * code is asked again - it can never let anyone in, so Redis is a safe home.
 *
 * The cookie value is `<userId>.<secret>`: the userId is there so a token can
 * only ever be checked against the account that signed in, never another.
 */
@Injectable()
export class TrustedDeviceService {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  /** Call after the emailed code was accepted. Returns the cookie value. */
  async issue(userId: string, userAgent?: string): Promise<string> {
    const secret = randomBytes(32).toString('base64url');
    await this.redis.set(
      deviceKey(userId, sha256(secret)),
      JSON.stringify({ createdAt: Date.now(), userAgent: (userAgent ?? '').slice(0, 200) }),
      'EX',
      TRUSTED_DEVICE_LIFETIME_SECONDS,
    );
    return `${userId}.${secret}`;
  }

  /** True only when the cookie was issued to THIS user and has not expired or been revoked. */
  async isTrusted(userId: string, cookieValue: string | undefined): Promise<boolean> {
    if (!cookieValue) return false;
    const dot = cookieValue.indexOf('.');
    if (dot <= 0) return false;
    if (cookieValue.slice(0, dot) !== userId) return false;
    const secret = cookieValue.slice(dot + 1);
    if (!secret) return false;
    return (await this.redis.exists(deviceKey(userId, sha256(secret)))) === 1;
  }

  /** Forget every remembered device of one user (password change or reset). */
  async revokeAll(userId: string): Promise<number> {
    let removed = 0;
    let cursor = '0';
    do {
      const [next, keys] = await this.redis.scan(cursor, 'MATCH', `trusted:${userId}:*`, 'COUNT', 100);
      cursor = next;
      if (keys.length > 0) removed += await this.redis.del(...keys);
    } while (cursor !== '0');
    return removed;
  }
}
