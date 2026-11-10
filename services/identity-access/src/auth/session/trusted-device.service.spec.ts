import 'dotenv/config';

import { describeWithRedis } from '../../../test/support/session-test-support';
import { REDIS_CLIENT } from '../../redis/redis.constants';
import { RedisModule } from '../../redis/redis.module';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';

import { PrismaModule } from '../../prisma/prisma.module';
import { TRUSTED_DEVICE_LIFETIME_SECONDS } from './session.constants';
import { TrustedDeviceService } from './trusted-device.service';

const describeRedis = describeWithRedis();

describeRedis('TrustedDeviceService - "remember this device"', () => {
  let service: TrustedDeviceService;
  let redis: Redis;
  const users: string[] = [];
  const newUser = () => {
    const id = randomUUID();
    users.push(id);
    return id;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), RedisModule, PrismaModule],
      providers: [TrustedDeviceService],
    }).compile();
    service = moduleRef.get(TrustedDeviceService);
    redis = moduleRef.get<Redis>(REDIS_CLIENT);
  });

  afterAll(async () => {
    for (const id of users) await service.revokeAll(id);
    await redis.quit();
  });

  it('trusts the device it issued to, for 30 days', async () => {
    const user = newUser();
    const cookie = await service.issue(user, 'jest');

    expect(await service.isTrusted(user, cookie)).toBe(true);

    const [key] = (await redis.keys(`trusted:${user}:*`)) as string[];
    const ttl = await redis.ttl(key);
    expect(ttl).toBeGreaterThan(TRUSTED_DEVICE_LIFETIME_SECONDS - 10);
    expect(ttl).toBeLessThanOrEqual(TRUSTED_DEVICE_LIFETIME_SECONDS);
    expect(TRUSTED_DEVICE_LIFETIME_SECONDS).toBe(30 * 24 * 60 * 60);
  });

  it('keeps only a hash of the secret, never the secret itself', async () => {
    const user = newUser();
    const cookie = await service.issue(user);
    const secret = cookie.slice(cookie.indexOf('.') + 1);

    const keys = await redis.keys(`trusted:${user}:*`);
    expect(keys).toHaveLength(1);
    expect(keys[0]).not.toContain(secret);
    expect(await redis.get(keys[0])).not.toContain(secret);
  });

  it('refuses a missing, malformed, forged or foreign cookie', async () => {
    const user = newUser();
    const other = newUser();
    const cookie = await service.issue(user);
    const secret = cookie.slice(cookie.indexOf('.') + 1);

    expect(await service.isTrusted(user, undefined)).toBe(false);
    expect(await service.isTrusted(user, '')).toBe(false);
    expect(await service.isTrusted(user, 'nodot')).toBe(false);
    expect(await service.isTrusted(user, `${user}.`)).toBe(false);
    expect(await service.isTrusted(user, `${user}.${secret}x`)).toBe(false);
    // The same secret presented for another account never works.
    expect(await service.isTrusted(other, cookie)).toBe(false);
    expect(await service.isTrusted(other, `${other}.${secret}`)).toBe(false);
  });

  it('forgets every device of one user and leaves other users alone', async () => {
    const user = newUser();
    const other = newUser();
    const a = await service.issue(user);
    const b = await service.issue(user);
    const keep = await service.issue(other);

    expect(await service.revokeAll(user)).toBe(2);
    expect(await service.isTrusted(user, a)).toBe(false);
    expect(await service.isTrusted(user, b)).toBe(false);
    expect(await service.isTrusted(other, keep)).toBe(true);
  });
});
