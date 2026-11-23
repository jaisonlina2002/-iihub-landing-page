// Loaded first so REDIS_HOST from a local .env is visible to the gate below.
import 'dotenv/config';

import { jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import Redis from 'ioredis';

import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { RedisModule } from '../../../../libs/cache/redis.module';
import { jwtOptionsFromConfig } from './jwt.config';
import { SessionExpiredException } from './session-expired.exception';
import {
  MAX_SESSIONS_PER_USER,
  SESSION_ABSOLUTE_LIFETIME_SECONDS,
  sessionKey,
} from './session.constants';
import { SessionService } from './session.service';
import { describeWithRedis, useTestClock } from '../../../../test/support/session-test-support';

const describeRedis = describeWithRedis();

jest.setTimeout(20_000);

const TEST_SECRET = 'session-limits-spec-secret';

/**
 * M2-6-16B: at most 3 sessions, the least recently used one goes first, the
 * same device replaces its own session, and the absolute cap is 30 days.
 */
/**
 * M2-6-16B: at most 3 sessions, the least recently used one goes first, the
 * same device replaces its own session, and the absolute cap is 30 days.
 *
 * The Sprint 6 sheet maps these cases to these tests:
 *   TC_SESS_001  at most 3 devices, the 4th evicts
 *   TC_SESS_002  the least recently used session is evicted
 *   TC_SESS_003  concurrency never exceeds 3
 *   TC_SESS_004  the same device replaces its own session
 *   TC_SESS_007  the 30-day absolute cap holds
 */
describeRedis('SessionService: the session limits (M2-6-16B)', () => {
  let module: TestingModule;
  let sessions: SessionService;
  let redis: Redis;
  let clock: ReturnType<typeof useTestClock>;
  const userIds: string[] = [];

  const newUser = () => {
    const id = randomUUID();
    userIds.push(id);
    return id;
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        RedisModule,
        JwtModule.register(
          jwtOptionsFromConfig({
            get: (key: string) =>
              ({ JWT_SECRET: TEST_SECRET, JWT_EXPIRES_IN: '30m' })[key],
          } as unknown as ConfigService),
        ),
      ],
      providers: [SessionService],
    }).compile();

    sessions = module.get(SessionService);
    redis = module.get(REDIS_CLIENT);
  });

  afterAll(async () => {
    for (const userId of userIds) await redis.del(sessionKey(userId));
    await module.close();
  });

  beforeEach(() => {
    clock = useTestClock();
  });

  afterEach(() => {
    clock.restore();
  });

  it('TC_SESS_001: keeps at most three sessions, and the fourth evicts the least recently used one', async () => {
    const userId = newUser();
    const created = [];
    for (let i = 0; i < 4; i += 1) {
      created.push(await sessions.createSession(userId));
      clock.advanceSeconds(1);
    }
    const [oldest] = created;

    expect(created[3].evictedSessionIds).toEqual([oldest.sessionId]);
    expect(await sessions.listSessionIds(userId)).toHaveLength(MAX_SESSIONS_PER_USER);
    await expect(sessions.authenticate(oldest.accessToken)).rejects.toBeInstanceOf(
      SessionExpiredException,
    );
  });

  it('TC_SESS_002: evicts the LEAST RECENTLY USED session, not the oldest one', async () => {
    const userId = newUser();
    const first = await sessions.createSession(userId);
    clock.advanceSeconds(1);
    const second = await sessions.createSession(userId);
    clock.advanceSeconds(1);
    await sessions.createSession(userId);
    clock.advanceSeconds(1);

    // The first session is used again, so it is no longer the least recently
    // used one - the second is.
    clock.advanceMinutes(2);
    await sessions.authenticate(first.accessToken);

    const fourth = await sessions.createSession(userId);

    expect(fourth.evictedSessionIds).toEqual([second.sessionId]);
    await expect(sessions.authenticate(first.accessToken)).resolves.toBeDefined();
    await expect(sessions.authenticate(second.accessToken)).rejects.toBeInstanceOf(
      SessionExpiredException,
    );
  });

  it('TC_SESS_003: ten sign-ins at once still leave exactly three sessions', async () => {
    const userId = newUser();

    // All ten arrive together, so the limit has to hold even when the
    // sessions being counted were all written in the same instant.
    await Promise.all(
      Array.from({ length: 10 }, () => sessions.createSession(userId)),
    );

    expect(await sessions.listSessionIds(userId)).toHaveLength(MAX_SESSIONS_PER_USER);
  });

  it('TC_SESS_004: the same device replaces its own session instead of taking another slot', async () => {
    const userId = newUser();
    const first = await sessions.createSession(userId, 'device-a');
    const second = await sessions.createSession(userId, 'device-b');
    const third = await sessions.createSession(userId, 'device-c');

    // The same browser signs in again: it takes over its own session rather
    // than adding a fourth and signing one of the others out.
    const again = await sessions.createSession(userId, 'device-a');

    expect(again.evictedSessionIds).toEqual([]);
    expect(await sessions.listSessionIds(userId)).toHaveLength(3);
    // The old session for that device is gone; the new one works.
    await expect(sessions.authenticate(first.accessToken)).rejects.toBeInstanceOf(
      SessionExpiredException,
    );
    await expect(sessions.authenticate(again.accessToken)).resolves.toBeDefined();
    await expect(sessions.authenticate(second.accessToken)).resolves.toBeDefined();
    await expect(sessions.authenticate(third.accessToken)).resolves.toBeDefined();
  });

  it('TC_SESS_007: the absolute cap is 30 days', () => {
    expect(SESSION_ABSOLUTE_LIFETIME_SECONDS).toBe(30 * 24 * 60 * 60);
  });

  it('TC_SESS_007: a session is gone after 30 days however active it is', async () => {
    const userId = newUser();
    const created = await sessions.createSession(userId);
    let refreshToken = created.refreshToken;

    // Stay active: a real user action every 25 minutes (M2-6-16A: a refresh
    // alone does not count) up to just short of 30 days.
    const steps = Math.floor((30 * 24 * 60 - 1) / 25);
    for (let i = 0; i < steps; i += 1) {
      clock.advanceMinutes(25);
      await sessions.recordActivity(userId, created.sessionId);
      ({ refreshToken } = await sessions.refresh(refreshToken));
    }

    clock.advanceMinutes(25); // now past 30 days since login
    await expect(sessions.refresh(refreshToken)).rejects.toBeInstanceOf(
      SessionExpiredException,
    );
  });

  it('the Redis key does not outlive the absolute cap', async () => {
    const userId = newUser();
    await sessions.createSession(userId);
    const ttl = await redis.ttl(sessionKey(userId));
    expect(ttl).toBeGreaterThan(30 * 24 * 3600 - 10);
    expect(ttl).toBeLessThanOrEqual(30 * 24 * 3600);
  });
});
