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
import { describeWithRedis, useTestClock } from '../../../../test/support/session-test-support';
import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { RedisModule } from '../../../../libs/cache/redis.module';
import { AuthModule } from '../auth.module';
import { SESSION_EXPIRED_MESSAGE, sessionKey } from './session.constants';
import { SessionService } from './session.service';

const describeRedis = describeWithRedis();

jest.setTimeout(20_000);

/**
 * M2-6-16A over HTTP: POST /api/session/activity.
 *
 * The route is the browser's way of saying "the person did something". The
 * test drives the real stack - the global guard, the controller, the
 * exception filter - so the status and body a client sees are what is
 * asserted.
 */
describeRedis('M2-6-16A: the activity route', () => {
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

  const activity = (accessToken?: string) => {
    const req = request(app.getHttpServer()).post('/api/session/activity').send({});
    return accessToken ? req.set('Authorization', `Bearer ${accessToken}`) : req;
  };

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'session-activity-http-secret';

    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        RedisModule,
        PrismaModule,
        AuditModule,
        AuthModule,
      ],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    sessions = module.get(SessionService);
    redis = module.get(REDIS_CLIENT);
  });

  afterAll(async () => {
    for (const userId of userIds) await redis.del(sessionKey(userId));
    await app.close();
  });

  beforeEach(() => {
    clock = useTestClock();
  });

  afterEach(() => {
    clock.restore();
  });

  it('records the activity and answers 204', async () => {
    const { accessToken } = await login();

    await activity(accessToken).expect(204);
  });

  it('answers 401 without a session, like every other protected route', async () => {
    const response = await activity().expect(401);
    expect(response.body).toEqual({ message: SESSION_EXPIRED_MESSAGE });
  });

  it('counts as activity, so the idle window measures it', async () => {
    const { userId, accessToken } = await login();
    const sessionId = (await sessions.listSessions(userId))[0].id;

    const lastActiveAt = async (): Promise<number> => {
      const raw = await redis.hget(sessionKey(userId), sessionId);
      return JSON.parse(raw as string).lastActiveAt as number;
    };

    const before = await lastActiveAt();
    clock.advanceMinutes(10);
    await activity(accessToken).expect(204);

    expect(await lastActiveAt()).toBe(Date.now());
    expect(await lastActiveAt()).toBeGreaterThan(before);
  });

  it('polling alone lets the session go idle, and one real action keeps it', async () => {
    const { userId, refreshToken } = await login();
    const sessionId = (await sessions.listSessions(userId))[0].id;

    const lastActiveAt = async (): Promise<number | null> => {
      const raw = await redis.hget(sessionKey(userId), sessionId);
      if (!raw) return null;
      return JSON.parse(raw).lastActiveAt as number;
    };

    // A browser that is only being polled: the bell's badge, and a token
    // refresh when the short-lived token runs out. Neither is a user action.
    let refresh = refreshToken;
    let refused = false;

    for (let i = 0; i < 6 && !refused; i += 1) {
      clock.advanceMinutes(20);
      const refreshed = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .send({ refreshToken: refresh });
      if (refreshed.status !== 200) {
        // Past the idle window the refresh is refused: polling cannot keep an
        // abandoned session alive.
        refused = true;
        break;
      }
      refresh = refreshed.body.refreshToken as string;
      await request(app.getHttpServer())
        .get('/api/notifications/unread-count')
        .set('Authorization', `Bearer ${refreshed.body.accessToken as string}`)
        .expect(200);
    }

    expect(refused).toBe(true);
    // The record is gone, so there is no lastActiveAt left to read: polling
    // never moved it.
    expect(await lastActiveAt()).toBeNull();
    await expect(sessions.listSessions(userId)).resolves.toEqual([]);
  });

  it('one real action keeps a session alive through the same polling', async () => {
    const { userId, refreshToken } = await login();

    let refresh = refreshToken;

    for (let i = 0; i < 6; i += 1) {
      clock.advanceMinutes(20);
      const refreshed = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .send({ refreshToken: refresh });
      expect(refreshed.status).toBe(200);
      refresh = refreshed.body.refreshToken as string;
      const token = refreshed.body.accessToken as string;

      // The person is reading: a real action every round.
      await activity(token).expect(204);
      await request(app.getHttpServer())
        .get('/api/notifications/unread-count')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    }

    expect(await sessions.listSessions(userId)).toHaveLength(1);
  });
});
