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
import { SESSION_IDLE_TIMEOUT_SECONDS, sessionKey } from './session.constants';
import { SessionService } from './session.service';
import { describeWithRedis, useTestClock } from '../../../../test/support/session-test-support';

const describeRedis = describeWithRedis();

jest.setTimeout(20_000);

const TEST_SECRET = 'session-activity-spec-secret';

/**
 * M2-6-16A: real-activity tracking (TC_SESS_005 and TC_SESS_006).
 *
 * The Sprint 6 sheet maps:
 *   TC_SESS_005  idle by real activity - one action resets the clock
 *   TC_SESS_006  polling does not extend the session
 *
 * The rule under test: the idle timeout is measured against REAL user
 * action. A tab that only polls - the bell's unread count every 15 seconds,
 * a token refresh, the socket heartbeat - must be signed out after the idle
 * window, while one scroll or click keeps the session alive.
 */
describeRedis('SessionService: real activity (M2-6-16A)', () => {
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

  const rejects = (promise: Promise<unknown>) =>
    expect(promise).rejects.toBeInstanceOf(SessionExpiredException);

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
    for (const userId of userIds) {
      await redis.del(sessionKey(userId));
    }
    await module.close();
  });

  beforeEach(() => {
    clock = useTestClock();
  });

  afterEach(() => {
    clock.restore();
  });

  it('TC_SESS_005 and TC_SESS_006: polling alone does not keep a session alive, but a user action does', async () => {
    const userId = newUser();
    const { accessToken } = await sessions.createSession(userId);

    // The bell polls every 15 seconds. That is a BACKGROUND request: the
    // session is checked, but it is not a user action.
    for (let i = 0; i < 20; i += 1) {
      clock.advanceSeconds(15);
      await expect(sessions.authenticate(accessToken, false)).resolves.toMatchObject({
        userId,
      });
    }

    // Now the person actually does something. That resets the clock.
    await sessions.recordActivity(userId, (await sessions.listSessions(userId))[0].id);

    // Polling for another long stretch must NOT keep it alive past the
    // window measured from the last real action.
    const idleMs = SESSION_IDLE_TIMEOUT_SECONDS * 1000;
    let expired = false;
    try {
      for (let elapsed = 0; elapsed < idleMs + 60_000; elapsed += 15_000) {
        clock.advanceSeconds(15);
        await sessions.authenticate(accessToken, false);
      }
    } catch (error) {
      expired = error instanceof SessionExpiredException;
    }
    expect(expired).toBe(true);
  });

  it('TC_SESS_005: a user-initiated request moves lastActiveAt, and a background one does not', async () => {
    const userId = newUser();
    const { accessToken } = await sessions.createSession(userId);
    const sessionId = (await sessions.listSessions(userId))[0].id;

    const readLastActiveAt = async (): Promise<number> => {
      const raw = await redis.hget(sessionKey(userId), sessionId);
      return JSON.parse(raw as string).lastActiveAt as number;
    };

    const afterCreate = await readLastActiveAt();
    expect(afterCreate).toBe(Date.now());

    // A background request: seen, but not an action.
    clock.advanceMinutes(5);
    await sessions.authenticate(accessToken, false);
    expect(await readLastActiveAt()).toBe(afterCreate);

    // A user-initiated request: an action.
    clock.advanceMinutes(5);
    await sessions.authenticate(accessToken, true);
    expect(await readLastActiveAt()).toBe(Date.now());
  });

  it('lastActiveAt moves at most once a minute, however fast the person acts', async () => {
    const userId = newUser();
    const { accessToken } = await sessions.createSession(userId);
    const sessionId = (await sessions.listSessions(userId))[0].id;

    const readLastActiveAt = async (): Promise<number> => {
      const raw = await redis.hget(sessionKey(userId), sessionId);
      return JSON.parse(raw as string).lastActiveAt as number;
    };

    const first = await readLastActiveAt();

    // Five actions inside one minute: only the first counts.
    for (let i = 0; i < 5; i += 1) {
      clock.advanceSeconds(5);
      await sessions.authenticate(accessToken, true);
    }
    expect(await readLastActiveAt()).toBe(first);

    // Past the minute, the next action counts.
    clock.advanceSeconds(60);
    await sessions.authenticate(accessToken, true);
    expect(await readLastActiveAt()).toBe(Date.now());
  });

  it('a refresh is refused once the session is idle', async () => {
    const userId = newUser();
    let { refreshToken } = await sessions.createSession(userId);

    // A refresh alone must not keep the session alive. The refresh token is
    // single-use, so each round takes the new one.
    for (let i = 0; i < 20; i += 1) {
      clock.advanceSeconds(15);
      ({ refreshToken } = await sessions.refresh(refreshToken));
    }

    // Past the idle window the refresh is refused.
    let refused = false;
    try {
      for (let elapsed = 0; elapsed < SESSION_IDLE_TIMEOUT_SECONDS * 1000 + 60_000; elapsed += 15_000) {
        clock.advanceSeconds(15);
        ({ refreshToken } = await sessions.refresh(refreshToken));
      }
    } catch (error) {
      refused = error instanceof SessionExpiredException;
    }
    expect(refused).toBe(true);
  });

  it('a session that nobody touched is refused, and the record is removed', async () => {
    const userId = newUser();
    const { accessToken } = await sessions.createSession(userId);

    // Past the idle window with no action at all.
    clock.advanceSeconds(SESSION_IDLE_TIMEOUT_SECONDS + 60);

    await rejects(sessions.authenticate(accessToken, false));
    expect(await sessions.listSessionIds(userId)).toEqual([]);
  });

  it('the sessions list carries lastActiveAt, so the UI can say how long the person has been away', async () => {
    const userId = newUser();
    await sessions.createSession(userId);
    const [session] = await sessions.listSessions(userId);
    expect(session.lastActiveAt).toBeInstanceOf(Date);
    expect(session.lastActiveAt.getTime()).toBe(Date.now());
  });
});
