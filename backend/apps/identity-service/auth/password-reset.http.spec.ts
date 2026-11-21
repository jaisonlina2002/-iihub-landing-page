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
import { AuditService } from '../../../libs/audit/audit.service';
import { OTP_PROVIDER } from '../otp/otp.constants';
import type { OtpProvider } from '../otp/otp-provider.interface';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RedisModule } from '../../../libs/cache/redis.module';
import { AuthModule } from './auth.module';
import { sessionKey } from './session/session.constants';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from '../../notification-service/notifications/notification.store';
const describeStack = describeWithDatabaseAndRedis('Password reset');

/**
 * M2-4-04 / TC_AUTH_016 end to end over HTTP: forgot-password, reset-password
 * and sign-in by username, against real Redis and Postgres. Only the CPaaS
 * provider is replaced, so the test can read the code without sending mail.
 */
describeStack('Forgot / reset password (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let redis: Redis;

  const outbox: { to: string; code: string }[] = [];
  const cpaas: OtpProvider = {
    name: 'fake-cpaas',
    sendEmail: jest.fn(async (to: string, code: string) => {
      outbox.push({ to, code });
    }),
    sendSms: jest.fn(async () => undefined),
  };
  const codeSentTo = (to: string) =>
    [...outbox].reverse().find((m) => m.to === to)?.code;

  const EMAIL = `reset-${randomUUID()}@iihub.test`;
  const USERNAME = `reset${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const OLD_PASSWORD = 'OldPassword@123';
  const NEW_PASSWORD = 'NewPassword@456';

  const forgot = (identifier: string) =>
    request(app.getHttpServer())
      .post('/api/auth/forgot-password')
      .send({ identifier });

  const reset = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/api/auth/reset-password').send(body);

  const login = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/api/auth/login').send(body);

  // Two-step sign-in: the password answer issues the OTP, the verify call
  // ends with the session. The cooldown is cleared first so two logins in
  // one test never hit the resend 429.
  const loginVerified = async (
    body: Record<string, unknown>,
    identifier: string,
  ) => {
    await redis.del(`otp:cooldown:${identifier.toLowerCase()}`);
    const first = await login(body).expect(200);
    expect(first.body).toEqual({ otpSent: true, user: expect.anything() });
    const code = await redis.get(`otp:code:${identifier.toLowerCase()}`);
    expect(code).toEqual(expect.any(String));
    const res = await request(app.getHttpServer())
      .post('/api/auth/otp/verify')
      .send({ identifier: identifier.toLowerCase(), otp: code })
      .expect(201);
    return res;
  };

  const me = (accessToken: string) =>
    request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

  const clearRateKeys = async () => {
    // Scoped to this suite's identifiers only: rate:failed-login / rate:otp
    // counters are asserted on by other suites running in parallel
    // (tc-auth-006's lockout, sign-up's OTP limit), so never wipe theirs.
    const keys = [
      `rate:otp:${EMAIL}`,
      `rate:otp:${USERNAME}`,
      `rate:failed-login:${EMAIL}`,
      `otp:attempts:${EMAIL}`,
      `otp:code:${EMAIL}`,
      `otp:cooldown:${EMAIL}`,
      // The IP login bucket is shared; clearing it only ever loosens limits
      // and this suite needs its own logins to pass.
      ...(await redis.keys('rate:login:*')),
    ];
    if (keys.length) await redis.del(...keys);
  };

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'password-reset-spec-secret';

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
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);

    notes = notificationsTable(app.get(NotificationStore, { strict: false }));
    redis = app.get(REDIS_CLIENT);

    // The CI database is migrated but never seeded - create the one active
    // account the whole suite uses. upsert keeps re-runs idempotent.
    await prisma.user.upsert({
      where: { email: EMAIL },
      update: { passwordHash: bcrypt.hashSync(OLD_PASSWORD, 10) },
      create: {
        fullName: 'Reset Person',
        firstName: 'Reset',
        lastName: 'Person',
        username: USERNAME,
        email: EMAIL,
        passwordHash: bcrypt.hashSync(OLD_PASSWORD, 10),
        accountRole: ['student'],
        consentAt: new Date(),
        accountState: 'active',
        emailVerified: true,
      },
    });
  }, 60000);

  beforeEach(async () => {
    await clearRateKeys();
  });

  afterAll(async () => {
    await clearRateKeys();
    // A sign-in raises the new-device alert (M2-6-12C) and changing the
    // password raises the password-change alert; notifications.user_id is ON
    // DELETE RESTRICT, so they go before the user.
    const users = await prisma.user.findMany({ where: { email: EMAIL }, select: { id: true } });
    const ids = users.map((u) => u.id);
    await notes.deleteMany({ where: { userId: { in: ids } } });
    await prisma.userDevice.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { email: EMAIL } });
    await redis.quit();
    await app.close();
  });

  it('answers identically for a known and an unknown identifier (no enumeration)', async () => {
    const known = await forgot(EMAIL).expect(200);
    const unknown = await forgot('nobody@iihub.test').expect(200);

    expect(known.body).toEqual(unknown.body);
    expect(known.body.message).toBe(
      'If an account exists, a verification code has been sent',
    );
    // The code went to the account's email and to nobody else.
    expect(codeSentTo(EMAIL)).toMatch(/^\d{6}$/);
    expect(codeSentTo('nobody@iihub.test')).toBeUndefined();
  });

  it('accepts the username as the forgot-password identifier', async () => {
    await forgot(USERNAME).expect(200);
    expect(codeSentTo(EMAIL)).toMatch(/^\d{6}$/);
  });

  it('429 after 3 forgot requests a minute (TC_SEC_002 / TC_AUTH_016)', async () => {
    await forgot(EMAIL).expect(200);
    await forgot(EMAIL).expect(200);
    await forgot(EMAIL).expect(200);

    const fourth = await forgot(EMAIL);
    expect(fourth.status).toBe(429);
    expect(fourth.headers['retry-after']).toBeDefined();
  });

  it('a wrong code answers 401 with attempts remaining and never changes the password', async () => {
    await forgot(EMAIL).expect(200);
    const wrong = codeSentTo(EMAIL) === '000000' ? '111111' : '000000';

    const res = await reset({
      identifier: EMAIL,
      otp: wrong,
      password: NEW_PASSWORD,
    }).expect(401);
    expect(res.body.attemptsRemaining).toBe(4);

    // The old password still works.
    await loginVerified({ identifier: EMAIL, password: OLD_PASSWORD }, EMAIL);
  });

  it('locks after 5 wrong codes (TC_AUTH_016)', async () => {
    await forgot(EMAIL).expect(200);
    const code = codeSentTo(EMAIL)!;
    const wrong = code === '000000' ? '111111' : '000000';

    for (let attempt = 1; attempt <= 4; attempt++) {
      await reset({
        identifier: EMAIL,
        otp: wrong,
        password: NEW_PASSWORD,
      }).expect(401);
    }

    const fifth = await reset({
      identifier: EMAIL,
      otp: wrong,
      password: NEW_PASSWORD,
    });
    expect(fifth.status).toBe(429);
    expect(fifth.headers['retry-after']).toBeDefined();

    // Even the real code is refused while the lock lasts.
    const withReal = await reset({
      identifier: EMAIL,
      otp: code,
      password: NEW_PASSWORD,
    });
    expect(withReal.status).toBe(429);
  });

  it('an expired (never requested) code answers 410', async () => {
    const res = await reset({
      identifier: EMAIL,
      otp: '123456',
      password: NEW_PASSWORD,
    }).expect(410);
    expect(res.body.message).toBe('Verification code expired');
  });

  it('a verified code sets the new password, ends every session and audits (TC_AUTH_016)', async () => {
    // Two live sessions that must both die on reset.
    const first = await loginVerified(
      { identifier: EMAIL, password: OLD_PASSWORD },
      EMAIL,
    );
    const second = await loginVerified(
      { identifier: EMAIL, password: OLD_PASSWORD },
      EMAIL,
    );
    await me(first.body.accessToken).expect(200);

    const user = await prisma.user.findUnique({ where: { email: EMAIL } });

    await forgot(EMAIL).expect(200);
    const code = codeSentTo(EMAIL)!;

    await reset({
      identifier: USERNAME,
      otp: code,
      password: NEW_PASSWORD,
    }).expect(200);

    // Both pre-reset sessions are gone - checked BEFORE signing in again,
    // because a fresh login would create a new session.
    await me(first.body.accessToken).expect(401);
    await me(second.body.accessToken).expect(401);
    expect(await redis.exists(sessionKey(user!.id))).toBe(0);

    // Old password is dead; the new one signs in.
    await login({ identifier: EMAIL, password: OLD_PASSWORD }).expect(401);
    await loginVerified({ identifier: EMAIL, password: NEW_PASSWORD }, EMAIL);

    // The audit trail has the password_reset row.
    const rows = await app
      .get(AuditService)
      .listByTarget('user', user!.id);
    expect(
      rows.some(
        (row) => row.action === 'password_reset' && row.result === 'success',
      ),
    ).toBe(true);

    // The code is single-use: replaying it answers 410.
    await reset({
      identifier: EMAIL,
      otp: code,
      password: 'Another@Pass1',
    }).expect(410);
  }, 30000);

  it('validates the reset body with the sign-up password rules', async () => {
    await reset({
      identifier: EMAIL,
      otp: '123456',
      password: 'short',
    }).expect(400);
    await reset({ identifier: EMAIL, otp: '12345', password: NEW_PASSWORD }).expect(
      400,
    );
    await reset({ identifier: 'not a handle', otp: '123456', password: NEW_PASSWORD }).expect(
      400,
    );
  });
});
