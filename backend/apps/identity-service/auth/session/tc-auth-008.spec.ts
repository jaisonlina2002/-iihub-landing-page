// Loaded first so REDIS_HOST from a local .env is visible to the gate below.
import 'dotenv/config';

import { jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';

import { AuditModule } from '../../../../libs/audit/audit.module';
import { AuditService } from '../../../../libs/audit/audit.service';
import { describeWithRedis,
  useTestClock,
} from '../../../../test/support/session-test-support';
import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { RedisModule } from '../../../../libs/cache/redis.module';
import { AuthModule } from '../auth.module';
import { RegistrationService } from '../registration/registration.service';
import { SESSION_EXPIRED_MESSAGE, SESSION_IDLE_TIMEOUT_SECONDS, sessionKey } from './session.constants';
import { SessionService } from './session.service';

const describeRedis = describeWithRedis();

/** The whole body - nothing else may be in it. */
const EXPIRED_BODY = { message: SESSION_EXPIRED_MESSAGE };

/** One step past the live idle window - whatever it is set to. */
const IDLE_OVER = SESSION_IDLE_TIMEOUT_SECONDS + 60;

/**
 * TC_AUTH_008 (IIHUB_Test_Cases_v4.xlsx, Session & Security): "Verify session
 * timeout after 30 minutes of inactivity and JWT expiration handling".
 * Expected: automatically logged out, prompted with 'Session Expired - Please
 * Login Again', token revoked. Drives the real HTTP stack (global
 * SessionGuard, controller, exception filter) so the exact status and body a
 * client sees are what is asserted.
 *
 * Product decision 30 Oct 2026 lengthened the idle window from 30 minutes to
 * 7 days (users were being logged out mid-work). The shape of the policy is
 * unchanged, so this suite still proves the TC_AUTH_008 behaviour - idle
 * expiry, revocation on first call, refresh sliding the window, JWT expiry -
 * against the window the constant now defines.
 */
describeRedis('TC_AUTH_008 - the idle window expires the session', () => {
  let app: INestApplication<App>;
  let sessions: SessionService;
  let redis: Redis;
  let clock: ReturnType<typeof useTestClock>;
  const userIds: string[] = [];

  const login = async () => {
    const userId = randomUUID();
    userIds.push(userId);
    return { userId, ...(await sessions.createSession(userId)) };
  };

  const me = (accessToken?: string) => {
    const req = request(app.getHttpServer()).get('/api/auth/me');
    return accessToken ? req.set('Authorization', `Bearer ${accessToken}`) : req;
  };

  const refresh = (refreshToken: string) =>
    request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken });

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'tc-auth-008-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        RedisModule,
        // AuthService now reads the users table and AuthController writes the
        // audit trail, so the global Prisma/Audit modules must be in this graph.
        PrismaModule,
        AuditModule,
        AuthModule,
      ],
    })
      // Sessions here belong to random UUIDs that are not rows in users, so a
      // real audit write would violate audit_log_actor_id_fkey. Audit calls
      // are asserted in auth.controller.spec.ts and tc-auth-006.spec.ts.
      .overrideProvider(AuditService)
      .useValue({ logAction: jest.fn(async () => undefined) })
      // Sign-up needs Postgres; the session gate does not. Stubbing it keeps
      // this suite Redis-only.
      .overrideProvider(RegistrationService)
      .useValue({})
      .compile();

    app = moduleRef.createNestApplication();
    // Same pipe as main.ts so DTO behaviour matches production.
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    sessions = app.get(SessionService);
    redis = app.get(REDIS_CLIENT);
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
    await app.close();
  });

  it('allows an authenticated request', async () => {
    const { userId, sessionId, accessToken } = await login();

    await me(accessToken).expect(200, { userId, sessionId });
  });

  // Mirrors the TC_AUTH_008 row in IIHUB_Test_Cases_v4.xlsx step for step
  // ("leave the session idle past the limit"): the 31-minute figure of the
  // original row is now the live window plus one minute.
  it('idle past the window -> any API call is logged out with "Session Expired - Please Login Again" and the token is revoked', async () => {
    // Precondition: user is logged in.
    const { userId, sessionId, accessToken, refreshToken } = await login();
    await me(accessToken).expect(200);

    // Step 1: leave the session idle longer than the window.
    clock.advanceSeconds(IDLE_OVER);

    // Step 2: attempt any API call.
    // Expected: logged out, prompted with the exact message.
    await me(accessToken).expect(401, EXPIRED_BODY);

    // Expected: token revoked - by that single call, not by a later one.
    expect(await redis.hexists(sessionKey(userId), sessionId)).toBe(0);
    await refresh(refreshToken).expect(401, EXPIRED_BODY);
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401, EXPIRED_BODY);
  });

  it('idle past the window -> the refresh call is rejected the same way', async () => {
    const { userId, sessionId, refreshToken } = await login();

    clock.advanceSeconds(IDLE_OVER);

    await refresh(refreshToken).expect(401, EXPIRED_BODY);
    expect(await redis.hexists(sessionKey(userId), sessionId)).toBe(0);
  });

  it('an active user stays signed in by refreshing before the idle limit', async () => {
    const { userId, sessionId, refreshToken } = await login();

    // 10 minutes after the refresh: the new access JWT (30 min) is still
    // valid, and the whole run stays inside the 7-day absolute cap, which
    // refreshes do NOT extend.
    clock.advanceSeconds(SESSION_IDLE_TIMEOUT_SECONDS - 7200);
    const res = await refresh(refreshToken).expect(200);

    expect(res.body).toEqual({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      tokenType: 'Bearer',
      expiresIn: 1800,
    });
    clock.advanceSeconds(600);
    await me(res.body.accessToken).expect(200, { userId, sessionId });
  });

  it('an expired access token gets the same 401', async () => {
    const { accessToken } = await login();
    clock.advanceMinutes(20);
    await me(accessToken).expect(200);
    clock.advanceMinutes(11); // JWT is 31 min old; session idle only 11 min

    await me(accessToken).expect(401, EXPIRED_BODY);
  });

  it.each([
    ['no Authorization header', undefined],
    ['a malformed token', 'not.a.jwt'],
  ])('rejects %s with the same 401', async (_label, token) => {
    await me(token).expect(401, EXPIRED_BODY);
  });

  it('rejects a non-Bearer scheme', async () => {
    const { accessToken } = await login();
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Basic ${accessToken}`)
      .expect(401, EXPIRED_BODY);
  });

  it('a 4th login evicts the oldest session', async () => {
    const userId = randomUUID();
    userIds.push(userId);
    const first = await sessions.createSession(userId);
    for (let i = 0; i < 3; i++) {
      clock.advanceSeconds(1);
      await sessions.createSession(userId);
    }

    await me(first.accessToken).expect(401, EXPIRED_BODY);
  });

  it('a used refresh token cannot be replayed', async () => {
    const { refreshToken } = await login();

    await refresh(refreshToken).expect(200);
    await refresh(refreshToken).expect(401, EXPIRED_BODY);
  });

  it('logout revokes both the session and the refresh token', async () => {
    const { accessToken, refreshToken } = await login();

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200, { message: 'Logged out' });

    await me(accessToken).expect(401, EXPIRED_BODY);
    await refresh(refreshToken).expect(401, EXPIRED_BODY);
  });

  it('logout itself requires a live session', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .expect(401, EXPIRED_BODY);
  });

  it('leaves public routes reachable without a token', async () => {
    // /api/auth/callback is public: Google sends the browser there before any
    // session exists. M2-4-07 turned it from a stub into the real callback, which
    // answers with a redirect (here back to /login: the state is not ours), never 401.
    const response = await request(app.getHttpServer())
      .get('/api/auth/callback')
      .query({ code: 'c', state: 's' });
    expect(response.status).toBe(302);
    expect(response.headers.location).toContain('/login?error=google_failed');
  });

  it('refresh with neither body nor cookie is the generic 401', async () => {
    // The empty body means "use the httpOnly refresh cookie" (browser flow);
    // with no cookie either there is no credential - same generic 401.
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({})
      .expect(401, EXPIRED_BODY);
  });

  it('still validates a malformed refresh body', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: 123 })
      .expect(400);
  });
});
