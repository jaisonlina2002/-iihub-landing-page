// Loaded first so REDIS_HOST and DATABASE_URL from a local .env are visible.
import 'dotenv/config';

import { jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithRedis } from '../../../test/support/session-test-support';
import { AuditService } from '../../../libs/audit/audit.service';
import { AuditModule } from '../../../libs/audit/audit.module';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RedisModule } from '../../../libs/cache/redis.module';
import { AuthModule } from './auth.module';
import { sessionKey } from './session/session.constants';
import { OTP_PROVIDER } from '../otp/otp.constants';
import type { OtpProvider } from '../otp/otp-provider.interface';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from '../../notification-service/notifications/notification.store';
const describeRedis = describeWithRedis();

// The beforeAll builds a Nest app, opens Prisma and writes three fixture
// users - under a full parallel run that can pass 5s on a busy machine.
jest.setTimeout(30_000);

const PASSWORD = 'Password@123';
const ACTIVE_EMAIL = 'tc-auth-006@iihub.test';
const PENDING_EMAIL = 'tc-auth-006-pending@iihub.test';
const LOCK_EMAIL = 'tc-auth-006-lock@iihub.test';
const ORG_EMAIL = 'tc-auth-006-org@iihub.test';

/** The exact body every failed login must return - never says which half. */
const GENERIC_401 = { statusCode: 401, message: 'Invalid email or password' };
const LOCK_429 = { statusCode: 429, message: 'Too many failed login attempts' };
/** M2-4-06 step 2: right password, wrong portal on /login. */
const MEMBER_PORTAL_403 = {
  statusCode: 403,
  message:
    'That looks like an organisation account, not a member account. Organisations sign in on the organisation sign-in page.',
};

/**
 * TC_AUTH_006 (IIHUB_Test_Cases_v4.xlsx, Login & Auth): "Verify successful
 * login with valid credentials (Email & Password)" plus the failure modes the
 * row implies: wrong password, unknown email, account not active yet, and the
 * TC_SEC_002 lockout. Drives the real HTTP stack (RateLimitGuard, controller,
 * SessionGuard) so the status and body asserted are what a client sees.
 *
 * AuditService is replaced with a no-op: the audit_log table is append-only,
 * so every run would leave permanent rows in the dev database. The login and
 * logout audit calls themselves are asserted in auth.controller.spec.ts.
 */
describeRedis('TC_AUTH_006 - Login with email and password', () => {
  let app: INestApplication<App>;
  let redis: Redis;
  let prisma: PrismaService;

  let notes: ReturnType<typeof notificationsTable>;
  // Same stub as the sign-up HTTP suite: only the CPaaS delivery is replaced,
  // so no real email goes out; the code is read from Redis via the helper.
  const cpaas: OtpProvider = {
    name: 'fake-cpaas-login',
    sendEmail: jest.fn(async () => undefined),
    sendSms: jest.fn(async () => undefined),
  };

  const login = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/api/auth/login').send(body);

  // Two-step sign-in: the password answer only issues an OTP. The verify
  // endpoint answers with the session. The code is read straight from Redis
  // under the live key the service wrote, so no provider network call runs.
  const loginAndVerify = async (
    body: Record<string, unknown>,
    identifier: string,
  ) => {
    const first = await login(body);
    expect(first.body).toEqual({
      otpSent: true,
      user: expect.anything(),
    });
    const code = await redis.get(`otp:code:${identifier.toLowerCase()}`);
    expect(code).toEqual(expect.any(String));
    const res = await request(app.getHttpServer())
      .post('/api/auth/otp/verify')
      .send({ identifier: identifier.toLowerCase(), otp: code })
      // POST default (201) - same as the sign-up suite documents.
      .expect(201);
    return res;
  };

  const me = (accessToken: string) =>
    request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

  const clearRateKeys = async () => {
    // Scoped to this suite's own addresses: other suites run in parallel on
    // the same Redis, and wiping every otp:code:* / failed-login key made
    // their codes and lockout counters vanish mid-test. The IP login bucket
    // is shared, and clearing it only ever loosens a limit.
    const own = [ACTIVE_EMAIL, PENDING_EMAIL, LOCK_EMAIL, ORG_EMAIL];
    const keys = [
      ...(await redis.keys('rate:login:*')),
      ...own.map((email) => `rate:failed-login:${email}`),
      // The sign-in OTP cooldown would outlive a single test (60 s), so the
      // later logins would trip the 429 instead of reaching the code.
      ...own.map((email) => `otp:cooldown:${email}`),
      ...own.map((email) => `otp:code:${email}`),
    ];
    if (keys.length) await redis.del(...keys);
  };

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'tc-auth-006-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        RedisModule,
        PrismaModule,
        AuditModule,
        AuthModule,
      ],
    })
      .overrideProvider(AuditService)
      .useValue({ logAction: jest.fn(async () => undefined) })
      .overrideProvider(OTP_PROVIDER)
      .useValue(cpaas)
      .compile();

    app = moduleRef.createNestApplication();
    // Same pipe as main.ts so DTO behaviour matches production.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    redis = app.get(REDIS_CLIENT);
    prisma = app.get(PrismaService);

    notes = notificationsTable(app.get(NotificationStore, { strict: false }));
    // The CI database is migrated but never seeded, so the fixtures are
    // created here. upsert keeps re-runs in the dev database idempotent.
    const hash = bcrypt.hashSync(PASSWORD, 10);
    await prisma.user.upsert({
      where: { email: ACTIVE_EMAIL },
      update: { passwordHash: hash, accountState: 'active', emailVerified: true },
      create: {
        fullName: 'TC Auth 006',
        firstName: 'TC',
        lastName: 'Auth 006',
        username: 'tc.auth006',
        email: ACTIVE_EMAIL,
        passwordHash: hash,
        accountRole: ['student'],
        consentAt: new Date(),
        accountState: 'active',
        emailVerified: true,
      },
    });
    await prisma.user.upsert({
      where: { email: PENDING_EMAIL },
      update: { passwordHash: hash, accountState: 'pending_verification' },
      create: {
        fullName: 'TC Auth 006 Pending',
        firstName: 'TC',
        lastName: 'Auth 006 Pending',
        username: 'tc.auth006pending',
        email: PENDING_EMAIL,
        passwordHash: hash,
        accountRole: ['student'],
        consentAt: new Date(),
        accountState: 'pending_verification',
      },
    });
    await prisma.user.upsert({
      where: { email: LOCK_EMAIL },
      update: { passwordHash: hash, accountState: 'active' },
      create: {
        fullName: 'TC Auth 006 Lock',
        firstName: 'TC',
        lastName: 'Auth 006 Lock',
        username: 'tc.auth006lock',
        email: LOCK_EMAIL,
        passwordHash: hash,
        accountRole: ['student'],
        consentAt: new Date(),
        accountState: 'active',
      },
    });
    // M2-4-06 step 2: an active organisation admin standing at the member
    // door. No org membership row is needed - the 403 keys on accountType.
    // accountRole mirrors what org registration writes (an empty list).
    await prisma.user.upsert({
      where: { email: ORG_EMAIL },
      update: { passwordHash: hash, accountState: 'active', accountType: 'organization' },
      create: {
        fullName: 'TC Auth 006 Org',
        firstName: 'TC',
        lastName: 'Auth 006 Org',
        username: 'tc.auth006org',
        email: ORG_EMAIL,
        passwordHash: hash,
        accountRole: [],
        consentAt: new Date(),
        accountState: 'active',
        emailVerified: true,
        accountType: 'organization',
      },
    });
  });

  beforeEach(async () => {
    // The login rate limit is keyed by IP (5/min) - without this the later
    // tests would trip the guard instead of reaching the code under test.
    await clearRateKeys();
  });

  afterAll(async () => {
    await clearRateKeys();
    // A sign-in from a second device raises the new-device alert (M2-6-12C),
    // and notifications.user_id is ON DELETE RESTRICT, so the notifications go
    // before the users.
    const users = await prisma.user.findMany({
      where: { email: { in: [ACTIVE_EMAIL, PENDING_EMAIL, LOCK_EMAIL, ORG_EMAIL] } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    await notes.deleteMany({ where: { userId: { in: ids } } });
    await prisma.userDevice.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({
      where: { email: { in: [ACTIVE_EMAIL, PENDING_EMAIL, LOCK_EMAIL, ORG_EMAIL] } },
    });
    await redis.quit();
    await app.close();
  });

  it('valid credentials flow through the OTP and the session works (Expected: successful login)', async () => {
    const res = await loginAndVerify(
      { email: ACTIVE_EMAIL, password: PASSWORD },
      ACTIVE_EMAIL,
    );

    expect(res.body).toEqual({
      message: 'Verification code verified',
      accountState: 'active',
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      tokenType: 'Bearer',
      expiresIn: 1800,
      user: {
        email: ACTIVE_EMAIL,
        accountRole: ['student'],
      },
    });

    // The token is a real session: /me resolves it with the account profile.
    const meRes = await me(res.body.accessToken);
    expect(meRes.body).toEqual({
      userId: expect.any(String),
      sessionId: expect.any(String),
      fullName: 'TC Auth 006',
      email: ACTIVE_EMAIL,
      phone: null,
      accountRole: ['student'],
      accountState: 'active',
      emailVerified: true,
      // Sign-up only verifies the email; the mobile number starts unverified.
      phoneVerified: false,
      // The work-email tick: set only once a work-domain address is proved
      // and checked (DomainVerificationService), not by a plain sign-in.
      verified: false,
      accountType: 'individual',
      hasPassword: true,
      authProvider: 'email',
      createdAt: expect.any(String),
      dateOfBirth: null, // private; none added yet
    });

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200, { message: 'Logged out' });

    await me(res.body.accessToken).expect(401, {
      message: 'Session Expired - Please Login Again',
    });
    expect(
      await redis.exists(sessionKey(meRes.body.userId as string)),
    ).toBe(0);
  });

  it('browser flow: OTP verify sets httpOnly cookies; /me and logout accept them without a header', async () => {
    const res = await loginAndVerify(
      { email: ACTIVE_EMAIL, password: PASSWORD },
      ACTIVE_EMAIL,
    );

    const setCookies = res.headers['set-cookie'] as unknown as string[];
    expect(setCookies).toBeDefined();
    const access = setCookies.find((c) => c.startsWith('i2hub_at='));
    const refresh = setCookies.find((c) => c.startsWith('i2hub_rt='));
    expect(access).toContain('HttpOnly');
    expect(refresh).toContain('HttpOnly');
    expect(refresh).toContain('Path=/api/auth');
    expect(access).not.toContain('Secure'); // dev is plain http (Safari)

    const cookiePairs = [access!.split(';')[0], refresh!.split(';')[0]];

    // /me resolves with ONLY the cookie - no Authorization header at all.
    const meRes = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', cookiePairs)
      .expect(200);
    expect(meRes.body).toMatchObject({
      email: ACTIVE_EMAIL,
      accountRole: ['student'],
    });

    // Logout via cookie answers 200 and expires both cookies (Max-Age=0).
    const out = await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', [cookiePairs[0]])
      .expect(200, { message: 'Logged out' });
    const cleared = out.headers['set-cookie'] as unknown as string[];
    expect(cleared.some((c) => c.startsWith('i2hub_at=;'))).toBe(true);
    expect(cleared.some((c) => c.startsWith('i2hub_rt=;'))).toBe(true);

    // The revoked session no longer authenticates from the old cookie value.
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', [cookiePairs[0]])
      .expect(401, { message: 'Session Expired - Please Login Again' });
  });

  it('the email is case-insensitive: Mixed-Case address logs in (stored lower-case)', async () => {
    const res = await loginAndVerify(
      { email: ACTIVE_EMAIL.toUpperCase(), password: PASSWORD },
      ACTIVE_EMAIL,
    );

    expect(res.body.user.email).toBe(ACTIVE_EMAIL);
  });

  it('signs in with the username as well as the email (TC_AUTH_006, M2-4-04)', async () => {
    const res = await loginAndVerify(
      { identifier: 'tc.auth006', password: PASSWORD },
      ACTIVE_EMAIL,
    );

    expect(res.body.user).toEqual({
      email: ACTIVE_EMAIL,
      accountRole: ['student'],
    });
  });

  it('an unknown username returns the same generic 401 (no enumeration)', async () => {
    const unknown = await login({
      identifier: 'nobody.here',
      password: PASSWORD,
    }).expect(401);
    const wrong = await login({
      email: ACTIVE_EMAIL,
      password: 'WrongPassword#1',
    }).expect(401);

    expect(unknown.body).toEqual(GENERIC_401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('a username with the wrong password returns the same generic 401', async () => {
    const res = await login({
      identifier: 'tc.auth006',
      password: 'WrongPassword#1',
    }).expect(401);

    expect(res.body).toEqual(GENERIC_401);
  });

  it('wrong password -> the one generic 401', async () => {
    const res = await login({
      email: ACTIVE_EMAIL,
      password: 'WrongPassword#1',
    }).expect(401);

    expect(res.body).toEqual(GENERIC_401);
  });

  it('unknown email -> a byte-identical 401 (no user enumeration)', async () => {
    const unknown = await login({
      email: 'nobody@iihub.test',
      password: PASSWORD,
    }).expect(401);
    const wrong = await login({
      email: ACTIVE_EMAIL,
      password: 'WrongPassword#1',
    }).expect(401);

    expect(unknown.body).toEqual(GENERIC_401);
    expect(unknown.body).toEqual(wrong.body);
  });

  // M2-4-06 step 2 - /login is the individual door, the mirror of the 403
  // the organisation door gives members.
  it('an organisation account with the right password -> 403 to the organisation portal, no session', async () => {
    const res = await login({ email: ORG_EMAIL, password: PASSWORD }).expect(403);

    expect(res.body).toEqual(MEMBER_PORTAL_403);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('an organisation account with a wrong password still gets the plain 401', async () => {
    const res = await login({
      email: ORG_EMAIL,
      password: 'WrongPassword#1',
    }).expect(401);

    expect(res.body).toEqual(GENERIC_401);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('an account that is not active yet cannot log in (TC_AUTH_004)', async () => {
    const res = await login({
      email: PENDING_EMAIL,
      password: PASSWORD,
    }).expect(401);

    expect(res.body).toEqual(GENERIC_401);
  });

  it('locks with Retry-After after 5 wrong passwords (TC_SEC_002)', async () => {
    // Other suites log in from the same IP while this one runs; empty the
    // shared IP bucket around each attempt so only the failed-login lock
    // can answer here (the lockout counter itself is never touched).
    const clearLoginBucket = async () => {
      const keys = await redis.keys('rate:login:*');
      if (keys.length) await redis.del(...keys);
    };

    for (let attempt = 1; attempt <= 4; attempt++) {
      await clearLoginBucket();
      await login({ email: LOCK_EMAIL, password: `wrong-${attempt}` }).expect(
        401,
        GENERIC_401,
      );
    }

    await clearLoginBucket();
    const fifth = await login({
      email: LOCK_EMAIL,
      password: 'wrong-5',
    }).expect(429);
    expect(fifth.body).toEqual({ ...LOCK_429, retryAfter: expect.any(Number) });
    expect(fifth.headers['retry-after']).toBeDefined();

    // The IP limit is cleared so the next call reaches the pre-check lock.
    await clearLoginBucket();

    const sixth = await login({ email: LOCK_EMAIL, password: 'still-wrong' });
    expect(sixth.status).toBe(429);
    expect(sixth.body).toEqual({ ...LOCK_429, retryAfter: expect.any(Number) });
    expect(sixth.headers['retry-after']).toBeDefined();
  });

  it('validates the login body', async () => {
    await login({}).expect(400);
    await login({ email: 'not-an-email', password: 12345678 }).expect(400);
  });
});
