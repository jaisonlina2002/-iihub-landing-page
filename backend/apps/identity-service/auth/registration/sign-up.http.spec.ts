// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../../test/support/integration-gates';
import { AuditModule } from '../../../../libs/audit/audit.module';
import { AuditService } from '../../../../libs/audit/audit.service';
import { OTP_POLICY, OTP_PROVIDER, OTP_REDIS_PREFIX } from '../../otp/otp.constants';
import type { OtpProvider } from '../../otp/otp-provider.interface';
import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { RedisModule } from '../../../../libs/cache/redis.module';
import { AuthModule } from '../auth.module';
import { REGISTRATION_MESSAGES, TERMS_VERSION } from './registration.constants';

const describeStack = describeWithDatabaseAndRedis('Sign-up provisioning');

/**
 * Sign-up end to end over HTTP: real controller, guards, ValidationPipe,
 * OtpService, Redis and Postgres. Only the CPaaS provider is replaced, so
 * no real email or SMS is sent and the test can read the code.
 */
describeStack('Sign-up provisioning (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;

  const outbox: { channel: 'email' | 'sms'; to: string; code: string }[] = [];
  const cpaas: OtpProvider = {
    name: 'fake-cpaas',
    sendEmail: jest.fn(async (to: string, code: string) => {
      outbox.push({ channel: 'email', to, code });
    }),
    sendSms: jest.fn(async (to: string, code: string) => {
      outbox.push({ channel: 'sms', to, code });
    }),
  };
  const codeSentTo = (to: string) =>
    [...outbox].reverse().find((m) => m.to === to)?.code;

  const newEmail = () => `signup-${randomUUID()}@iihub.test`;

  // UNIQUE(users.phone): every row needs its own number. Random beats a
  // counter because spec files run in parallel workers.
  const newMobile = () =>
    `9${Math.floor(Math.random() * 1e9)
      .toString()
      .padStart(9, '0')}`;

  // TC_AUTH_001 test data (M2-4-03: name split, no accountRole).
  const signUp = (overrides: Record<string, unknown> = {}) =>
    request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        firstName: 'Aakash',
        lastName: 'S',
        email: newEmail(),
        mobile: newMobile(),
        password: 'Password@123',
        acceptTerms: true,
        ...overrides,
      });

  const verify = (identifier: string, otp: string) =>
    request(app.getHttpServer())
      .post('/api/auth/otp/verify')
      .send({ identifier, otp });

  const userByEmail = (email: string) =>
    prisma.user.findUnique({ where: { email } });

  /** Any 6-digit code that is not the real one. */
  const wrongCodeFor = (email: string) =>
    codeSentTo(email) === '000000' ? '111111' : '000000';

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'sign-up-spec-secret';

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
    redis = app.get(REDIS_CLIENT);
  }, 60000);

  beforeEach(async () => {
    // Every request here comes from 127.0.0.1, so reset the registration
    // buckets; the rate-limit tests below fill them on purpose.
    const keys = await redis.keys('rate:registration:*');
    if (keys.length) await redis.del(...keys);
  });

  afterAll(async () => {
    await redis.quit();
    await app.close();
  });

  describe('POST /api/auth/register', () => {
    it('TC_AUTH_001: creates exactly one row and sends the code to email and mobile', async () => {
      const email = newEmail();
      const mobile = newMobile();

      await signUp({ email, mobile }).expect(201, {
        message: 'Verification code sent',
        verification: 'sent',
      });

      expect(await prisma.user.count({ where: { email } })).toBe(1);
      await expect(userByEmail(email)).resolves.toMatchObject({
        accountState: 'pending_verification',
        accountType: 'individual',
        accountRole: [],
        termsVersion: TERMS_VERSION,
        emailVerified: false,
        firstName: 'Aakash',
        lastName: 'S',
        phone: `+91${mobile}`,
      });
      const emailCode = codeSentTo(email);
      expect(emailCode).toMatch(/^\d{6}$/);
      expect(cpaas.sendSms).toHaveBeenCalledWith(`+91${mobile}`, emailCode);
    });

    it('re-registering the same email -> 409, never a second row', async () => {
      const email = newEmail();
      await signUp({ email }).expect(201);

      const res = await signUp({
        email: email.toUpperCase(),
        firstName: 'Someone',
        lastName: 'Else',
      }).expect(409);

      expect(res.body).toMatchObject({
        statusCode: 409,
        message: REGISTRATION_MESSAGES.DUPLICATE_EMAIL,
      });
      expect(await prisma.user.count({ where: { email } })).toBe(1);
    });

    it('re-registering the same mobile -> 409 with the mobile message', async () => {
      const mobile = newMobile();
      await signUp({ mobile }).expect(201);

      const res = await signUp({ mobile, email: newEmail() }).expect(409);

      expect(res.body).toMatchObject({
        statusCode: 409,
        message: REGISTRATION_MESSAGES.DUPLICATE_MOBILE,
      });
    });

    it('an unknown property is rejected and creates nothing', async () => {
      const email = newEmail();

      const res = await signUp({ email, accountRole: 'student' }).expect(400);

      expect(JSON.stringify(res.body)).toContain('accountRole');
      expect(await userByEmail(email)).toBeNull();
    });

    it('TC_AUTH_002: unchecked T&C is rejected and creates nothing', async () => {
      const email = newEmail();

      const res = await signUp({ email, acceptTerms: false }).expect(400);

      expect(res.body.message).toEqual([REGISTRATION_MESSAGES.TERMS]);
      expect(await userByEmail(email)).toBeNull();
    });

    it.each(['98765', '987654321099', '98765ABCD0'])(
      'TC_AUTH_003: mobile %s is rejected and creates nothing',
      async (mobile) => {
        const email = newEmail();

        const res = await signUp({ email, mobile }).expect(400);

        expect(res.body.message).toEqual([REGISTRATION_MESSAGES.MOBILE]);
        expect(await userByEmail(email)).toBeNull();
      },
    );

    // One email can spawn at most five account attempts an hour, then the
    // address is refused. The limit is keyed by identifier (the email), not by
    // IP: the same person retrying a typo is capped, while a campus of a lakh
    // students registering from one NAT address is never locked out together.
    it('allows 5 registrations for one email per hour, then 429', async () => {
      const email = newEmail();
      const mobile = newMobile();

      await signUp({ email, mobile }).expect(201);

      // The next four attempts are duplicates - the per-email budget must
      // still let them reach the service, which answers 409 on the unique
      // violation rather than rate-limiting.
      for (let i = 0; i < 4; i++) {
        await signUp({ email, mobile }).expect(409);
      }

      const blocked = await signUp({ email, mobile }).expect(429);

      expect(blocked.headers['retry-after']).toBeDefined();
      // The budget is wall-clock only, never an assertion: five bcrypt hashes
      // at cost 12 (~0.5 s each) can take far longer on a small dev machine, and
      // timing out here orphans the in-flight signups and destabilises the next
      // test (CI still finishes in seconds).
    }, 120000);

    // The per-IP ceiling exists so a single source cannot register a million
    // addresses an hour; a whole campus behind one NAT must be able to register
    // - far below the ceiling, always above a script.
    it('lets a campus of students register from one IP', async () => {
      // Six distinct brand-new addresses from one IP (127.0.0.1 in the test
      // stack): with the old per-IP limit of five per hour this is impossible,
      // which is exactly the campus-wide sign-up outage we fixed.
      const emails = Array.from({ length: 6 }, () => newEmail());

      for (const email of emails) {
        await signUp({ email }).expect(201);
      }
    }, 120000);

    it('still creates the account when CPaaS fails, and says so', async () => {
      const email = newEmail();
      jest.mocked(cpaas.sendEmail).mockRejectedValueOnce(new Error('Otp delivery failed'));

      const res = await signUp({ email }).expect(201);

      expect(res.body.verification).toBe('failed');
      expect(await prisma.user.count({ where: { email } })).toBe(1);
    });
  });

  // POST /otp/verify answers 201 (Nest's POST default) - the existing
  // contract from M2-3-05, with the sign-in added by M2-4-03.
  describe('POST /api/auth/otp/verify', () => {
    it('TC_AUTH_005: a correct code activates the account AND signs the person in', async () => {
      const email = newEmail();
      await signUp({ email }).expect(201);

      const res = await verify(email, codeSentTo(email)!).expect(201);

      expect(res.body).toMatchObject({
        message: 'Verification code verified',
        accountState: 'active',
      });
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.refreshToken).toEqual(expect.any(String));
      expect(res.body.user).toMatchObject({ email });

      const cookies = String(res.headers['set-cookie']);
      expect(cookies).toContain('i2hub_at=');
      expect(cookies).toContain('i2hub_rt=');
      expect(cookies.toLowerCase()).toContain('httponly');

      await expect(userByEmail(email)).resolves.toMatchObject({
        emailVerified: true,
        accountState: 'active',
      });

      const user = await userByEmail(email);
      const events = await app.get(AuditService).listByTarget('user', user!.id);
      expect(events.some((event) => event.action === 'login' && event.sessionId)).toBe(
        true,
      );
    });

    it.each(['college_admin', 'corporate_admin'])(
      'sending the retired admin persona %s is a rejected unknown property (M2-4-03)',
      async (accountRole) => {
        const email = newEmail();

        await signUp({ email, accountRole }).expect(400);

        // Nothing was written: the DTO rejects before the service runs.
        await expect(userByEmail(email)).resolves.toBeNull();
      },
    );

    it('accepts the email in any case', async () => {
      const email = newEmail();
      await signUp({ email }).expect(201);

      await verify(email.toUpperCase(), codeSentTo(email)!).expect(201);
    });

    it('a wrong code -> 401 with attempts remaining, account unchanged', async () => {
      const email = newEmail();
      await signUp({ email }).expect(201);

      await verify(email, wrongCodeFor(email)).expect(401, {
        statusCode: 401,
        message: 'Invalid verification code',
        attemptsRemaining: OTP_POLICY.MAX_WRONG_ATTEMPTS - 1,
      });

      await expect(userByEmail(email)).resolves.toMatchObject({
        emailVerified: false,
        accountState: 'pending_verification',
      });
    });

    it('an expired code -> 410', async () => {
      const email = newEmail();
      await signUp({ email }).expect(201);
      const code = codeSentTo(email)!;

      // Let Redis expire the code for real instead of waiting 10 minutes.
      await redis.pexpire(`${OTP_REDIS_PREFIX.CODE}${email}`, 1);
      await new Promise((resolve) => setTimeout(resolve, 20));

      await verify(email, code).expect(410, {
        statusCode: 410,
        message: 'Verification code expired',
      });
    });

    it('5 wrong attempts -> lockout; even the right code is then refused', async () => {
      const email = newEmail();
      await signUp({ email }).expect(201);
      const wrong = wrongCodeFor(email);

      // Attempts 1-4 report what is left - none is cut off by a rate limit.
      for (let left = 4; left >= 1; left--) {
        await verify(email, wrong).expect(401).expect((res) => {
          expect(res.body.attemptsRemaining).toBe(left);
        });
      }

      const fifth = await verify(email, wrong).expect(429);
      expect(fifth.body).toMatchObject({ message: 'Too many incorrect attempts' });

      await verify(email, codeSentTo(email)!).expect(429);
      await expect(userByEmail(email)).resolves.toMatchObject({
        emailVerified: false,
        accountState: 'pending_verification',
      });
    });
  });

  it('resend is blocked for 60 s after the code was sent', async () => {
    const email = newEmail();
    await signUp({ email }).expect(201);

    const res = await request(app.getHttpServer())
      .post('/api/auth/otp/resend')
      .send({ identifier: email })
      .expect(429);

    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(
      OTP_POLICY.RESEND_COOLDOWN_SECONDS,
    );
  });
});
