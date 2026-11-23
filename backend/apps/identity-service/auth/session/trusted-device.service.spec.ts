import 'dotenv/config';

import { describeWithRedis } from '../../../../test/support/session-test-support';
import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { RedisModule } from '../../../../libs/cache/redis.module';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';

import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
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

  // M2-6-18B: the "Don't ask for a code for 30 days" list on the
  // Sign-in & security page.
  it('lists the remembered devices with their label, and forgets one of them', async () => {
    const user = newUser();
    const other = newUser();
    await service.issue(user, 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0');
    await service.issue(user, 'Mozilla/5.0 (iPhone) Safari/17.0');
    const foreign = await service.issue(other);

    const list = await service.listTrusted(user);
    expect(list).toHaveLength(2);
    for (const device of list) {
      // The browser and the OS family, never a version and never a secret.
      expect(device.device).not.toMatch(/\d{2,}\.\d/);
      expect(device.id).toMatch(/^[0-9a-f]{64}$/);
      expect(device.trustedAt).toBeInstanceOf(Date);
    }
    // The other account's device is never in this list.
    expect(list.some((device) => device.id === foreign.slice(foreign.indexOf('.') + 1))).toBe(false);

    const first = list[0]!;
    expect(await service.revokeTrusted(user, first.id)).toBe(true);
    expect(await service.listTrusted(user)).toHaveLength(1);
  });

  it('will not forget a device that is not this person’s', async () => {
    const user = newUser();
    const other = newUser();
    await service.issue(user);
    const list = await service.listTrusted(user);

    // Another account's id, and anything that is not one, change nothing.
    expect(await service.revokeTrusted(other, list[0]!.id)).toBe(false);
    expect(await service.revokeTrusted(user, 'not-a-hash')).toBe(false);
    expect(await service.listTrusted(user)).toHaveLength(1);
  });
});
