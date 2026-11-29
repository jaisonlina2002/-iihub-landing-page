// Loaded first so REDIS_HOST from a local .env is visible to the gate below.
import 'dotenv/config';

import { jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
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

// Redis round-trips occasionally exceed Jest's 5s default when the whole
// suite runs in parallel on a busy machine.
jest.setTimeout(20_000);

const TEST_SECRET = 'session-spec-secret';

describeRedis('SessionService (Redis)', () => {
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

  beforeEach(() => {
    clock = useTestClock();
  });

  afterEach(() => {
    clock.restore();
  });

  afterAll(async () => {
    if (userIds.length) await redis.del(...userIds.map(sessionKey));
    await redis.quit();
    await module.close();
  });

  describe('creation', () => {
    it('stores the session under session:<userId> and issues a 30m Bearer token', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId);

      expect(await redis.hexists(`session:${userId}`, created.sessionId)).toBe(1);
      expect(created.tokenType).toBe('Bearer');
      expect(created.expiresIn).toBe(1800);
      expect(created.evictedSessionIds).toEqual([]);
      await expect(sessions.authenticate(created.accessToken)).resolves.toEqual({
        userId,
        sessionId: created.sessionId,
      });
    });

    it('never stores the refresh token itself', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId);
      const raw = await redis.hget(sessionKey(userId), created.sessionId);
      const secret = created.refreshToken.split('.')[2];

      expect(raw).not.toContain(secret);
    });

    it('expires the Redis key no later than the 30-day absolute lifetime', async () => {
      const userId = newUser();
      await sessions.createSession(userId);
      const ttl = await redis.ttl(sessionKey(userId));

      expect(ttl).toBeGreaterThan(30 * 24 * 3600 - 10);
      expect(ttl).toBeLessThanOrEqual(30 * 24 * 3600);
    });
  });

  describe('idle timeout (window from session.constants.ts)', () => {
    const IDLE = SESSION_IDLE_TIMEOUT_SECONDS;
    const idleOver = (over = 60) => clock.advanceSeconds(IDLE + over);

    it('rejects a session idle past the window and revokes it on the first API call', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId);

      idleOver();

      // One call only. Its JWT has expired too, yet the session is still revoked.
      await rejects(sessions.authenticate(created.accessToken));
      expect(await sessions.listSessionIds(userId)).toEqual([]);
      await rejects(sessions.refresh(created.refreshToken));
    });

    it('rejects a refresh after the idle window and revokes the session', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId);

      idleOver();

      await rejects(sessions.refresh(created.refreshToken));
      expect(await sessions.listSessionIds(userId)).toEqual([]);
    });

    it('rejects at exactly the idle limit', async () => {
      const created = await sessions.createSession(newUser());
      clock.advanceSeconds(IDLE);
      await rejects(sessions.refresh(created.refreshToken));
    });

    it('keeps an active session alive past 30 minutes - the window slides', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId);

      // 20-minute hops: the access token (30 min) stays valid at the first
      // authenticate, and everything is far inside the idle + absolute caps.
      clock.advanceMinutes(20);
      await sessions.authenticate(created.accessToken);
      clock.advanceMinutes(20); // 40 min since login, 20 since last request
      const refreshed = await sessions.refresh(created.refreshToken);
      clock.advanceMinutes(20);

      await expect(sessions.authenticate(refreshed.accessToken)).resolves.toEqual(
        { userId, sessionId: created.sessionId },
      );
    });

    it('rejects an expired JWT even while the session is still alive', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId);
      clock.advanceMinutes(20);
      await sessions.authenticate(created.accessToken);
      clock.advanceMinutes(11); // token is 31 min old, session idle 11 min

      await rejects(sessions.authenticate(created.accessToken));
      // The session itself survives; the client just needs to refresh.
      expect(await sessions.listSessionIds(userId)).toEqual([created.sessionId]);
      await expect(sessions.refresh(created.refreshToken)).resolves.toBeDefined();
    });

    it('an expired token signed with another secret cannot revoke a session', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId);
      const forged = new JwtService({ secret: 'not-our-secret' }).sign(
        { sub: userId, sid: created.sessionId },
        { expiresIn: 1 },
      );
      clock.advanceMinutes(31);

      await rejects(sessions.authenticate(forged));
      // The session record itself outlives the request - rejection without
      // revocation; it dies later only by policy (idle/absolute).
      expect(await redis.hexists(sessionKey(userId), created.sessionId)).toBe(1);
    });

    it('an expired token without a session id is just rejected', async () => {
      const jwt = module.get(JwtService);
      const token = jwt.sign({ sub: newUser() });
      clock.advanceMinutes(31);

      await rejects(sessions.authenticate(token));
    });
  });

  describe('absolute lifetime (30 days)', () => {
    it('ends the session after 30 days however active it is', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId);
      let refreshToken = created.refreshToken;

      // Stay active: a real user action every 25 minutes up to just short of
      // 30 days. Since M2-6-16A a refresh alone does not count as activity, so
      // the test records an action each round - that is what "however active
      // it is" has to mean now.
      const steps = Math.floor((30 * 24 * 60 - 1) / 25);
      for (let i = 0; i < steps; i++) {
        clock.advanceMinutes(25);
        await sessions.recordActivity(userId, created.sessionId);
        ({ refreshToken } = await sessions.refresh(refreshToken));
      }

      clock.advanceMinutes(25); // now past 30 days since login
      await rejects(sessions.refresh(refreshToken));
    });

    it('keeps a rememberMe session alive past the 1-hour idle window', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId, undefined, { rememberMe: true });

      clock.advanceMinutes(120); // 2 hours idle (> 1h default)
      const refreshed = await sessions.refresh(created.refreshToken);
      await expect(sessions.authenticate(refreshed.accessToken)).resolves.toMatchObject({ userId });
    });
  });

  describe('max 3 sessions per user', () => {
    it('a 4th session evicts the oldest', async () => {
      const userId = newUser();
      const created = [];
      for (let i = 0; i < 4; i++) {
        created.push(await sessions.createSession(userId));
        clock.advanceSeconds(1);
      }
      const [oldest, ...rest] = created;

      expect(created[3].evictedSessionIds).toEqual([oldest.sessionId]);
      expect(await sessions.listSessionIds(userId)).toEqual(
        rest.map((s) => s.sessionId),
      );
      await rejects(sessions.authenticate(oldest.accessToken));
      await rejects(sessions.refresh(oldest.refreshToken));
      for (const live of rest) {
        await expect(sessions.authenticate(live.accessToken)).resolves.toBeDefined();
      }
    });

    it('evicts by login time, not by recent activity', async () => {
      const userId = newUser();
      const first = await sessions.createSession(userId);
      clock.advanceSeconds(1);
      const second = await sessions.createSession(userId);
      clock.advanceSeconds(1);
      await sessions.createSession(userId);
      clock.advanceSeconds(1);
      await sessions.authenticate(first.accessToken); // first is now most recently used

      const fourth = await sessions.createSession(userId);

      expect(fourth.evictedSessionIds).toEqual([first.sessionId]);
      await expect(sessions.authenticate(second.accessToken)).resolves.toBeDefined();
    });

    it('does not let dead sessions use up the limit', async () => {
      const userId = newUser();
      for (let i = 0; i < 3; i++) await sessions.createSession(userId);
      // One step past the window (which now equals the 7-day absolute cap:
      // dead is dead by whichever limit lands first).
      clock.advanceSeconds(SESSION_IDLE_TIMEOUT_SECONDS + 60);

      const fresh = await sessions.createSession(userId);

      expect(fresh.evictedSessionIds).toEqual([]);
      expect(await sessions.listSessionIds(userId)).toEqual([fresh.sessionId]);
    });

    it('keeps the limit per user', async () => {
      const a = newUser();
      const b = newUser();
      for (let i = 0; i < 3; i++) await sessions.createSession(a);
      const other = await sessions.createSession(b);

      expect(other.evictedSessionIds).toEqual([]);
      expect(await sessions.listSessionIds(a)).toHaveLength(3);
    });
  });

  describe('refresh token rotation', () => {
    it('returns a new refresh token for the same session', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId);
      const rotated = await sessions.refresh(created.refreshToken);

      expect(rotated.refreshToken).not.toBe(created.refreshToken);
      await expect(sessions.authenticate(rotated.accessToken)).resolves.toEqual({
        userId,
        sessionId: created.sessionId,
      });
    });

    it('a used refresh token cannot be replayed', async () => {
      const created = await sessions.createSession(newUser());
      await sessions.refresh(created.refreshToken);

      await rejects(sessions.refresh(created.refreshToken));
    });

    it('replaying a used token revokes the session it belonged to', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId);
      const rotated = await sessions.refresh(created.refreshToken);

      await rejects(sessions.refresh(created.refreshToken));

      await rejects(sessions.refresh(rotated.refreshToken));
      await rejects(sessions.authenticate(rotated.accessToken));
      expect(await sessions.listSessionIds(userId)).toEqual([]);
    });

    it('lets only one of two concurrent refreshes with the same token win', async () => {
      const created = await sessions.createSession(newUser());
      const results = await Promise.allSettled([
        sessions.refresh(created.refreshToken),
        sessions.refresh(created.refreshToken),
      ]);

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    });
  });

  describe('logout', () => {
    it('revokes the session and its refresh token', async () => {
      const userId = newUser();
      const created = await sessions.createSession(userId);

      await sessions.revoke(userId, created.sessionId);

      await rejects(sessions.authenticate(created.accessToken));
      await rejects(sessions.refresh(created.refreshToken));
    });

    it('leaves the user’s other sessions alone', async () => {
      const userId = newUser();
      const a = await sessions.createSession(userId);
      const b = await sessions.createSession(userId);

      await sessions.revoke(userId, a.sessionId);

      await expect(sessions.authenticate(b.accessToken)).resolves.toBeDefined();
    });
  });

  describe('rejects bad tokens', () => {
    it.each([
      ['garbage', 'not-a-jwt'],
      ['empty', ''],
    ])('access token: %s', async (_label, token) => {
      await rejects(sessions.authenticate(token));
    });

    it('access token signed with another secret', async () => {
      const userId = newUser();
      const { sessionId } = await sessions.createSession(userId);
      const forged = new JwtService({ secret: 'not-our-secret' }).sign({
        sub: userId,
        sid: sessionId,
      });
      await rejects(sessions.authenticate(forged));
    });

    it('unsigned (alg none) access token', async () => {
      const userId = newUser();
      const { sessionId } = await sessions.createSession(userId);
      const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const now = Math.floor(Date.now() / 1000);
      const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: userId, sid: sessionId, iat: now, exp: now + 60 })}.`;
      await rejects(sessions.authenticate(unsigned));
    });

    it('validly signed token without a session id', async () => {
      const jwt = module.get(JwtService);
      await rejects(sessions.authenticate(jwt.sign({ sub: newUser() })));
    });

    it.each([
      ['garbage', 'nope'],
      ['wrong shape', 'a.b.c'],
    ])('refresh token: %s', async (_label, token) => {
      await rejects(sessions.refresh(token));
    });

    it('well-formed refresh token for an unknown session', async () => {
      const token = `${newUser()}.${randomUUID()}.${'A'.repeat(43)}`;
      await rejects(sessions.refresh(token));
    });
  });
});
