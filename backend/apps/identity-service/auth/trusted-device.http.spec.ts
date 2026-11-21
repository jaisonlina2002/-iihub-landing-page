// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { AuditModule } from '../../../libs/audit/audit.module';
import { OTP_PROVIDER } from '../otp/otp.constants';
import type { OtpProvider } from '../otp/otp-provider.interface';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RedisModule } from '../../../libs/cache/redis.module';
import { AuthModule } from './auth.module';
import { TRUSTED_DEVICE_LIFETIME_SECONDS } from './session/session.constants';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from '../../notification-service/notifications/notification.store';
const describeStack = describeWithDatabaseAndRedis('Remember this device');

/**
 * "Remember this device" over HTTP, against real Redis and Postgres: a ticked
 * sign-in leaves a 30-day cookie, and a later sign-in with the right password
 * and that cookie skips the emailed code. Only the CPaaS provider is replaced.
 */
describeStack('Remember this device (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let redis: Redis;

  const cpaas: OtpProvider = {
    name: 'fake-cpaas',
    sendEmail: jest.fn(async () => undefined),
    sendSms: jest.fn(async () => undefined),
  };

  const PASSWORD = 'Remember@123';
  const NEW_PASSWORD = 'Changed@45678';
  const tag = randomUUID().replace(/-/g, '').slice(0, 10);
  const emailA = `trust-a-${tag}@iihub.test`;
  const emailB = `trust-b-${tag}@iihub.test`;

  const login = (email: string, password: string, cookie?: string) => {
    const req = request(app.getHttpServer()).post('/api/auth/login').send({ email, password });
    return cookie ? req.set('Cookie', cookie) : req;
  };

  const verify = (email: string, otp: string, rememberMe?: unknown) =>
    request(app.getHttpServer())
      .post('/api/auth/otp/verify')
      .send({ identifier: email, otp, ...(rememberMe === undefined ? {} : { rememberMe }) });

  const setCookies = (res: request.Response): string[] =>
    ([] as string[]).concat((res.headers['set-cookie'] as unknown as string[] | undefined) ?? []);

  const deviceCookie = (res: request.Response): string | undefined =>
    setCookies(res).find((c) => c.startsWith('i2hub_td='));

  /** The `name=value` part of a Set-Cookie line, ready to send back. */
  const asRequestCookie = (setCookie: string) => setCookie.split(';')[0];

  const clearState = async (email: string) => {
    await redis.del(
      `otp:cooldown:${email}`,
      `otp:code:${email}`,
      `otp:attempts:${email}`,
      `rate:failed-login:${email}`,
      ...(await redis.keys('rate:login:*')),
    );
  };

  /** Password step then the emailed code, with or without the box ticked. */
  const signInWithCode = async (email: string, rememberMe?: boolean) => {
    await clearState(email);
    await login(email, PASSWORD).expect(200);
    const code = (await redis.get(`otp:code:${email}`))!;
    return verify(email, code, rememberMe).expect(201);
  };

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'trusted-device-spec-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
      ],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(cpaas)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);

    notes = notificationsTable(app.get(NotificationStore, { strict: false }));
    redis = app.get(REDIS_CLIENT);

    for (const [i, email] of [emailA, emailB].entries()) {
      await prisma.user.upsert({
        where: { email },
        update: { passwordHash: bcrypt.hashSync(PASSWORD, 10) },
        create: {
          fullName: `Trust ${i}`,
          firstName: 'Trust',
          lastName: `${i}`,
          username: `trust${i}${tag}`,
          email,
          passwordHash: bcrypt.hashSync(PASSWORD, 10),
          accountRole: ['student'],
          consentAt: new Date(),
          accountState: 'active',
          emailVerified: true,
        },
      });
    }
  }, 60000);

  afterAll(async () => {
    for (const email of [emailA, emailB]) await clearState(email);
    const users = await prisma.user.findMany({ where: { email: { in: [emailA, emailB] } }, select: { id: true } });
    for (const u of users) {
      const keys = await redis.keys(`trusted:${u.id}:*`);
      if (keys.length) await redis.del(...keys);
    }
    // A sign-in from a second device raises the new-device alert (M2-6-12C),
    // and notifications.user_id is ON DELETE RESTRICT, so the notifications go
    // before the users.
    const ids = users.map((u) => u.id);
    await notes.deleteMany({ where: { userId: { in: ids } } });
    await prisma.userDevice.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { email: { in: [emailA, emailB] } } });
    await redis.quit();
    await app.close();
  });

  /**
   * M2-6-16B: at most three devices may be signed in at once. The fourth
   * sign-in pushes the least recently used session out, and the person is
   * told - an Account & Security notification, which always arrives.
   */
  it('tells the person when a sign-in signed another of their sessions out', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: emailA } });
    await notes.deleteMany({ where: { userId: user.id } });
    await clearState(emailA);

    // Four sign-ins, each from a different device (no device cookie), so the
    // fourth has to push one out.
    for (let i = 0; i < 4; i += 1) {
      await clearState(emailA);
      await login(emailA, PASSWORD).expect(200);
      const code = (await redis.get(`otp:code:${emailA}`))!;
      await verify(emailA, code).expect(201);
    }

    // The notice is in the notification centre, as a security alert.
    const notices = await notes.findMany({ where: { userId: user.id } });
    const eviction = notices.find((n) => /signed out/i.test(n.title));
    expect(eviction).toBeDefined();
    expect(eviction!.type).toBe('security_alert');
  });

  it('leaves no cookie when the box is not ticked, and asks for the code again next time', async () => {
    const res = await signInWithCode(emailA);

    expect(deviceCookie(res)).toBeUndefined();
    expect(res.body.deviceRemembered).toBeUndefined();

    await clearState(emailA);
    const again = await login(emailA, PASSWORD).expect(200);
    expect(again.body.otpSent).toBe(true);
    expect(again.body.trustedDevice).toBeUndefined();
  });

  it('ticked: a correct code leaves a 30-day httpOnly cookie scoped to the auth routes', async () => {
    const res = await signInWithCode(emailA, true);

    expect(res.body.deviceRemembered).toBe(true);
    const cookie = deviceCookie(res)!;
    expect(cookie).toBeDefined();
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/auth');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain(`Max-Age=${TRUSTED_DEVICE_LIFETIME_SECONDS}`);
    // The session cookies are still set as usual.
    expect(setCookies(res).some((c) => c.startsWith('i2hub_at='))).toBe(true);
  });

  it('sending the box with a wrong code leaves nothing: it can never skip anything by itself', async () => {
    await clearState(emailA);
    await login(emailA, PASSWORD).expect(200);
    const code = (await redis.get(`otp:code:${emailA}`))!;
    const wrong = code === '000000' ? '111111' : '000000';

    const res = await verify(emailA, wrong, true).expect(401);
    expect(deviceCookie(res)).toBeUndefined();
  });

  it('a remembered device signs in with the password alone: no code is sent and a session starts', async () => {
    const remembered = await signInWithCode(emailA, true);
    const cookie = asRequestCookie(deviceCookie(remembered)!);

    await clearState(emailA);
    const res = await login(emailA, PASSWORD, cookie).expect(200);

    expect(res.body.otpSent).toBe(false);
    expect(res.body.trustedDevice).toBe(true);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(setCookies(res).some((c) => c.startsWith('i2hub_at='))).toBe(true);
    expect(await redis.get(`otp:code:${emailA}`)).toBeNull();

    const me = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
    expect(me.body.email).toBe(emailA);
  });

  it('never skips the password: a wrong one is still a 401 with the cookie present', async () => {
    const remembered = await signInWithCode(emailA, true);
    const cookie = asRequestCookie(deviceCookie(remembered)!);

    await clearState(emailA);
    const res = await login(emailA, 'Wrong@Password1', cookie).expect(401);
    expect(res.body.accessToken).toBeUndefined();
  });

  it('another account never inherits it: B with A\'s cookie is asked for the code', async () => {
    const remembered = await signInWithCode(emailA, true);
    const cookieOfA = asRequestCookie(deviceCookie(remembered)!);

    await clearState(emailB);
    const res = await login(emailB, PASSWORD, cookieOfA).expect(200);
    expect(res.body.otpSent).toBe(true);
    expect(res.body.trustedDevice).toBeUndefined();
  });

  it('a forged or tampered cookie is asked for the code', async () => {
    const remembered = await signInWithCode(emailA, true);
    const real = asRequestCookie(deviceCookie(remembered)!);

    for (const bad of ['i2hub_td=garbage', 'i2hub_td=', `${real}x`, 'i2hub_td=.secret']) {
      await clearState(emailA);
      const res = await login(emailA, PASSWORD, bad).expect(200);
      expect(res.body.otpSent).toBe(true);
    }
  });

  it('a password reset forgets every remembered device', async () => {
    const remembered = await signInWithCode(emailA, true);
    const cookie = asRequestCookie(deviceCookie(remembered)!);

    // Works before the reset ...
    await clearState(emailA);
    expect((await login(emailA, PASSWORD, cookie).expect(200)).body.trustedDevice).toBe(true);

    // ... a forgot + reset round trip ...
    await clearState(emailA);
    await request(app.getHttpServer()).post('/api/auth/forgot-password').send({ identifier: emailA }).expect(200);
    const code = (await redis.get(`otp:code:${emailA}`))!;
    await request(app.getHttpServer())
      .post('/api/auth/reset-password')
      .send({ identifier: emailA, otp: code, password: NEW_PASSWORD })
      .expect(200);

    // ... and the same cookie no longer skips the code.
    await clearState(emailA);
    const after = await login(emailA, NEW_PASSWORD, cookie).expect(200);
    expect(after.body.otpSent).toBe(true);
    expect(after.body.trustedDevice).toBeUndefined();
  });

  it('refuses a rememberMe that is not a boolean', async () => {
    await clearState(emailB);
    await login(emailB, PASSWORD).expect(200);
    const code = (await redis.get(`otp:code:${emailB}`))!;
    await verify(emailB, code, 'yes').expect(400);
  });
});
