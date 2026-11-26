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
import { OTP_PROVIDER } from '../../otp/otp.constants';
import type { OtpProvider } from '../../otp/otp-provider.interface';
import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { RedisModule } from '../../../../libs/cache/redis.module';
import { AuthModule } from '../auth.module';
import { REGISTRATION_MESSAGES, TERMS_VERSION } from '../registration/registration.constants';
import type { GoogleOAuthClient, GoogleProfile } from './google-oauth.client';
import { GOOGLE_OAUTH_CLIENT } from './google.constants';

const describeStack = describeWithDatabaseAndRedis('Google sign-in');

const WEB = 'https://web.example.test';

/** A stand-in for Google: no network, and the test decides what Google "says". */
class FakeGoogle implements GoogleOAuthClient {
  profile!: GoogleProfile;
  failExchange = false;
  readonly exchangeCode = jest.fn<GoogleOAuthClient['exchangeCode']>(async () => {
    if (this.failExchange) throw new Error('invalid_grant');
    return { accessToken: 'fake-access-token' };
  });
  readonly fetchProfile = jest.fn<GoogleOAuthClient['fetchProfile']>(async () => this.profile);

  authorizationUrl({ state, codeChallenge }: { state: string; codeChallenge: string }): string {
    const params = new URLSearchParams({
      client_id: 'test-client',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });
    return `https://accounts.google.test/auth?${params.toString()}`;
  }
}

/**
 * Google sign-in end to end over HTTP: real controllers, guards, Redis and
 * Postgres; only Google itself is replaced. The three outcomes of the task:
 * a new and an existing Google user both reach the app, and an unverified
 * Google email is refused (TC_AUTH_007).
 */
describeStack('Google sign-in (HTTP) - TC_AUTH_007', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;
  const google = new FakeGoogle();
  const savedEnv = { ...process.env };

  const outbox: unknown[] = [];
  const cpaas: OtpProvider = {
    name: 'fake-cpaas',
    sendEmail: jest.fn(async (to: string, code: string) => void outbox.push({ to, code })),
    sendSms: jest.fn(async (to: string, code: string) => void outbox.push({ to, code })),
  };

  // The per-IP rate limits share Redis keys with the other HTTP specs, which run
  // in parallel workers. Every request here has its own client address.
  const randomIp = () =>
    `10.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;

  const newProfile = (overrides: Partial<GoogleProfile> = {}): GoogleProfile => ({
    sub: `sub-${randomUUID()}`,
    email: `g-${randomUUID()}@example-google.test`,
    emailVerified: true,
    name: 'Asha Rao',
    givenName: 'Asha',
    familyName: 'Rao',
    picture: 'https://lh3.example.test/asha.jpg',
    ...overrides,
  });

  const newMobile = () =>
    `9${Math.floor(Math.random() * 1e9)
      .toString()
      .padStart(9, '0')}`;

  /** Every Set-Cookie value that starts with `name=`. */
  const cookieOf = (res: request.Response, name: string): string | undefined => {
    const header = res.headers['set-cookie'] as unknown as string[] | undefined;
    return (header ?? []).find((c) => c.startsWith(`${name}=`));
  };
  const cookieValue = (res: request.Response, name: string): string | undefined => {
    const c = cookieOf(res, name);
    return c ? decodeURIComponent(c.split(';')[0].slice(name.length + 1)) : undefined;
  };

  /** GET /api/auth/google, then the callback Google would send the browser to. */
  const signInWithGoogle = async (
    profile: GoogleProfile,
    options: { ip?: string; callbackQuery?: Record<string, string> } = {},
  ) => {
    const ip = options.ip ?? randomIp();
    google.profile = profile;
    const start = await request(app.getHttpServer())
      .get('/api/auth/google')
      .set('X-Forwarded-For', ip);
    const state = new URL(start.headers.location).searchParams.get('state') ?? '';
    const query = new URLSearchParams(options.callbackQuery ?? { code: 'auth-code', state });
    const callback = await request(app.getHttpServer())
      .get(`/api/auth/callback?${query.toString()}`)
      .set('X-Forwarded-For', ip)
      .set('Cookie', `i2hub_g_state=${state}`);
    return { ip, start, state, callback };
  };

  const confirm = (
    body: Record<string, unknown>,
    pendingTicket?: string,
  ): request.Test => {
    const req = request(app.getHttpServer())
      .post('/api/auth/google/confirm')
      .set('X-Forwarded-For', randomIp())
      .send(body);
    return pendingTicket ? req.set('Cookie', `i2hub_g_pending=${pendingTicket}`) : req;
  };

  const asNewPerson = async (profile = newProfile()) => {
    const { callback } = await signInWithGoogle(profile);
    return { profile, callback, ticket: cookieValue(callback, 'i2hub_g_pending') as string };
  };

  const makeUser = (overrides: Record<string, unknown> = {}) =>
    prisma.user.create({
      data: {
        fullName: 'Existing Person',
        firstName: 'Existing',
        username: `u${randomUUID().replace(/-/g, '').slice(0, 12)}`,
        email: `e-${randomUUID()}@example-google.test`,
        authProvider: 'email',
        passwordHash: 'not-a-real-hash',
        accountType: 'individual',
        accountState: 'active',
        emailVerified: true,
        consentAt: new Date(),
        ...overrides,
      } as never,
    });

  const failedAudit = (ip: string) =>
    prisma.auditLog.findFirst({
      where: { action: 'login_failed', ipAddress: ip },
      orderBy: { timestamp: 'desc' },
    });

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'google-spec-secret';
    process.env.GOOGLE_CLIENT_ID = 'test-client';
    process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
    process.env.GOOGLE_REDIRECT_URI = 'https://api.example.test/api/auth/callback';
    process.env.WEB_APP_URL = WEB;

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
      .overrideProvider(GOOGLE_OAUTH_CLIENT)
      .useValue(google)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.getHttpAdapter().getInstance().set('trust proxy', true);
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(REDIS_CLIENT);
  }, 60000);

  beforeEach(() => {
    google.failExchange = false;
    google.exchangeCode.mockClear();
    google.fetchProfile.mockClear();
  });

  afterAll(async () => {
    process.env = { ...savedEnv };
    await redis.quit();
    await app.close();
  });

  describe('GET /api/auth/google (start)', () => {
    it('redirects to Google with state and an S256 challenge, and binds the browser with a cookie', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/auth/google')
        .set('X-Forwarded-For', randomIp())
        .expect(302);

      const url = new URL(res.headers.location);
      expect(url.origin).toBe('https://accounts.google.test');
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const state = url.searchParams.get('state');
      expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);

      const cookie = cookieOf(res, 'i2hub_g_state') ?? '';
      expect(cookieValue(res, 'i2hub_g_state')).toBe(state);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('Path=/api/auth');
      // the verifier is kept on the server, never sent to the browser or to Google
      expect(await redis.exists(`oauth:google:state:${state}`)).toBe(1);
      expect(decodeURIComponent(res.headers.location)).not.toContain(
        (await redis.get(`oauth:google:state:${state}`)) as string,
      );
    });

    it('goes back to /login with a reason when the OAuth client is not set up', async () => {
      const saved = process.env.GOOGLE_CLIENT_ID;
      process.env.GOOGLE_CLIENT_ID = '';
      try {
        const ip = randomIp();
        const res = await request(app.getHttpServer())
          .get('/api/auth/google')
          .set('X-Forwarded-For', ip)
          .expect(302);
        expect(res.headers.location).toBe(`${WEB}/login?error=google_failed&reason=not_configured`);
        expect(cookieOf(res, 'i2hub_g_state')).toBeUndefined();
        expect((await failedAudit(ip))?.newValue).toMatchObject({
          provider: 'google',
          reason: 'not_configured',
        });
      } finally {
        process.env.GOOGLE_CLIENT_ID = saved;
      }
    });
  });

  describe('a NEW Google user', () => {
    it('is sent to the confirm screen, with nothing created yet', async () => {
      const { profile, callback, ticket } = await asNewPerson();

      expect(callback.status).toBe(302);
      const location = new URL(callback.headers.location);
      expect(location.origin + location.pathname).toBe(`${WEB}/google/confirm`);
      expect(location.searchParams.get('name')).toBe(profile.name);
      expect(location.searchParams.get('email')).toBe(profile.email);
      expect(ticket).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(cookieOf(callback, 'i2hub_at')).toBeUndefined();
      expect(await prisma.user.findUnique({ where: { email: profile.email } })).toBeNull();
      // the state cookie is spent
      expect(cookieOf(callback, 'i2hub_g_state')).toContain('Max-Age=0');
    });

    it('can read the profile held for them, but only with their own ticket', async () => {
      const { profile, ticket } = await asNewPerson();

      const res = await request(app.getHttpServer())
        .get('/api/auth/google/pending')
        .set('X-Forwarded-For', randomIp())
        .set('Cookie', `i2hub_g_pending=${ticket}`)
        .expect(200);
      expect(res.body).toEqual({ name: profile.name, email: profile.email, picture: profile.picture });

      await request(app.getHttpServer())
        .get('/api/auth/google/pending')
        .set('X-Forwarded-For', randomIp())
        .expect(401);
      await request(app.getHttpServer())
        .get('/api/auth/google/pending')
        .set('X-Forwarded-For', randomIp())
        .set('Cookie', 'i2hub_g_pending=not-a-real-ticket')
        .expect(401);
    });

    it('creates an active, verified account on confirm, signs them in, and reaches the app', async () => {
      const { profile, ticket } = await asNewPerson();
      const mobile = newMobile();

      const res = await confirm({ mobile, acceptTerms: true }, ticket).expect(201);

      expect(res.body).toEqual({ message: 'account created' });
      expect(cookieOf(res, 'i2hub_at')).toBeDefined();
      expect(cookieOf(res, 'i2hub_rt')).toContain('Path=/api/auth');
      expect(cookieOf(res, 'i2hub_g_pending')).toContain('Max-Age=0');

      const user = await prisma.user.findUnique({ where: { email: profile.email } });
      expect(user).toMatchObject({
        accountType: 'individual',
        accountState: 'active',
        emailVerified: true,
        authProvider: 'google',
        passwordHash: null,
        oauthSub: profile.sub,
        avatarUrl: profile.picture,
        firstName: 'Asha',
        lastName: 'Rao',
        fullName: 'Asha Rao',
        phone: `+91${mobile}`,
        termsVersion: TERMS_VERSION,
        accountRole: [],
      });
      expect(user?.username).toMatch(/^[a-z][a-z0-9._]{2,29}$/);
      expect(user?.consentAt).toBeInstanceOf(Date);

      // "reaches the app": the new session opens a protected route
      const me = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('X-Forwarded-For', randomIp())
        .set('Cookie', `i2hub_at=${cookieValue(res, 'i2hub_at')}`)
        .expect(200);
      expect(me.body).toMatchObject({ email: profile.email, accountState: 'active' });

      // audited: the account, then the sign-in
      const rows = await prisma.auditLog.findMany({ where: { entityId: user?.id } });
      // Google proved a work-domain address, so the verified tick is granted too.
      expect(rows.map((r) => r.action).sort()).toEqual(['login', 'register', 'verified_badge_granted']);
      expect(rows.find((r) => r.action === 'login')?.newValue).toMatchObject({ provider: 'google' });
    });

    it('works without a mobile number (optional) and uses the email for the name when Google sends none', async () => {
      const { profile, ticket } = await asNewPerson(
        newProfile({ name: 'solo', givenName: undefined, familyName: undefined, picture: undefined }),
      );
      await confirm({ acceptTerms: true, mobile: '' }, ticket).expect(201);
      const user = await prisma.user.findUnique({ where: { email: profile.email } });
      expect(user).toMatchObject({ phone: null, avatarUrl: null, firstName: 'solo', lastName: null });
    });

    it('cannot confirm without ticking the Terms, or with a bad mobile, and nothing is created', async () => {
      const { profile, ticket } = await asNewPerson();

      const noTerms = await confirm({ acceptTerms: false }, ticket).expect(400);
      expect(noTerms.body.message).toEqual([REGISTRATION_MESSAGES.TERMS]);
      await confirm({ acceptTerms: true, mobile: '12345' }, ticket).expect(400);
      // name and email are NOT accepted from the client
      await confirm({ acceptTerms: true, email: 'someone@else.test', name: 'Mallory' }, ticket).expect(400);

      expect(await prisma.user.findUnique({ where: { email: profile.email } })).toBeNull();
      // the ticket survived the failed attempts
      await confirm({ acceptTerms: true }, ticket).expect(201);
    });

    it('cannot confirm without the pending ticket, and a ticket works only once', async () => {
      await confirm({ acceptTerms: true }).expect(401);
      await confirm({ acceptTerms: true }, 'forged-ticket').expect(401);

      const { ticket } = await asNewPerson();
      await confirm({ acceptTerms: true }, ticket).expect(201);
      await confirm({ acceptTerms: true }, ticket).expect(401);
    });

    it('is refused when the mobile number belongs to someone else', async () => {
      const mobile = newMobile();
      await makeUser({ phone: `+91${mobile}` });
      const { profile, ticket } = await asNewPerson();

      const res = await confirm({ acceptTerms: true, mobile }, ticket).expect(409);
      expect(res.body.message).toBe(REGISTRATION_MESSAGES.DUPLICATE_MOBILE);
      expect(await prisma.user.findUnique({ where: { email: profile.email } })).toBeNull();
    });

    it('is refused when the email was registered while they were on the confirm screen', async () => {
      const { profile, ticket } = await asNewPerson();
      await makeUser({ email: profile.email });

      const res = await confirm({ acceptTerms: true }, ticket).expect(409);
      expect(res.body.message).toBe(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
    });
  });

  describe('an EXISTING Google user', () => {
    it('signs in again straight to the app, with no second account', async () => {
      const { profile, ticket } = await asNewPerson();
      await confirm({ acceptTerms: true }, ticket).expect(201);
      const before = await prisma.user.count({ where: { email: profile.email } });

      const { callback } = await signInWithGoogle(profile);

      expect(callback.status).toBe(302);
      expect(callback.headers.location).toBe(`${WEB}/welcome`);
      expect(cookieOf(callback, 'i2hub_at')).toBeDefined();
      expect(cookieOf(callback, 'i2hub_rt')).toBeDefined();
      expect(await prisma.user.count({ where: { email: profile.email } })).toBe(before);
      expect(await prisma.user.count({ where: { oauthSub: profile.sub } })).toBe(1);

      const me = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('X-Forwarded-For', randomIp())
        .set('Cookie', `i2hub_at=${cookieValue(callback, 'i2hub_at')}`)
        .expect(200);
      expect(me.body.email).toBe(profile.email);
    });

    it('is recognised by the Google account id even after the Google email changes', async () => {
      const { profile, ticket } = await asNewPerson();
      await confirm({ acceptTerms: true }, ticket).expect(201);

      const { callback } = await signInWithGoogle({ ...profile, email: `new-${profile.email}` });

      expect(callback.headers.location).toBe(`${WEB}/welcome`);
      expect(await prisma.user.count({ where: { email: `new-${profile.email}` } })).toBe(0);
    });

    it('is refused when the account has been suspended', async () => {
      const { profile, ticket } = await asNewPerson();
      await confirm({ acceptTerms: true }, ticket).expect(201);
      await prisma.user.update({ where: { oauthSub: profile.sub }, data: { accountState: 'suspended' } });

      const { callback, ip } = await signInWithGoogle(profile);

      expect(callback.headers.location).toBe(`${WEB}/login?error=google_failed&reason=account_inactive`);
      expect(cookieOf(callback, 'i2hub_at')).toBeUndefined();
      expect((await failedAudit(ip))?.newValue).toMatchObject({ reason: 'account_inactive' });
    });
  });

  describe('the same verified email as an account that already exists', () => {
    it('links Google to it and signs the person in - never a duplicate', async () => {
      const existing = await makeUser();
      const profile = newProfile({ email: existing.email });

      const { callback } = await signInWithGoogle(profile);

      expect(callback.headers.location).toBe(`${WEB}/welcome`);
      expect(cookieOf(callback, 'i2hub_at')).toBeDefined();
      expect(await prisma.user.count({ where: { email: existing.email } })).toBe(1);
      const linked = await prisma.user.findUnique({ where: { id: existing.id } });
      expect(linked).toMatchObject({
        oauthSub: profile.sub,
        emailVerified: true,
        accountState: 'active',
        avatarUrl: profile.picture,
        // a verified account keeps its own password
        passwordHash: 'not-a-real-hash',
      });
      const rows = await prisma.auditLog.findMany({ where: { entityId: existing.id } });
      expect(rows.map((r) => r.action).sort()).toEqual(['google_link', 'login', 'verified_badge_granted']);
    });

    it('keeps the photo the person already has', async () => {
      const existing = await makeUser({ avatarUrl: 'https://own.example.test/me.png' });
      await signInWithGoogle(newProfile({ email: existing.email }));
      expect((await prisma.user.findUnique({ where: { id: existing.id } }))?.avatarUrl).toBe(
        'https://own.example.test/me.png',
      );
    });

    it('activates an account still waiting for its email code, and drops the password set by whoever registered it', async () => {
      // Someone could register a stranger's address with a password of their own.
      // Google proves who really owns the address, so that password must not survive.
      const pending = await makeUser({ accountState: 'pending_verification', emailVerified: false });

      const { callback } = await signInWithGoogle(newProfile({ email: pending.email }));

      expect(callback.headers.location).toBe(`${WEB}/welcome`);
      const row = await prisma.user.findUnique({ where: { id: pending.id } });
      expect(row).toMatchObject({ accountState: 'active', emailVerified: true, passwordHash: null });
    });

    it('is refused when that account is already linked to a DIFFERENT Google account', async () => {
      const existing = await makeUser({ oauthSub: `other-${randomUUID()}` });

      const { callback, ip } = await signInWithGoogle(newProfile({ email: existing.email }));

      expect(callback.headers.location).toBe(`${WEB}/login?error=google_failed&reason=account_conflict`);
      expect((await failedAudit(ip))?.newValue).toMatchObject({ reason: 'account_conflict' });
      expect((await prisma.user.findUnique({ where: { id: existing.id } }))?.oauthSub).not.toBeNull();
    });

    it('is refused for a suspended account', async () => {
      const existing = await makeUser({ accountState: 'suspended' });
      const { callback } = await signInWithGoogle(newProfile({ email: existing.email }));
      expect(callback.headers.location).toBe(`${WEB}/login?error=google_failed&reason=account_inactive`);
    });
  });

  describe('Google is for individuals only', () => {
    it('refuses an organisation account with the same email and links nothing', async () => {
      const org = await makeUser({ accountType: 'organization' });
      const profile = newProfile({ email: org.email });

      const { callback, ip } = await signInWithGoogle(profile);

      expect(callback.headers.location).toBe(`${WEB}/login?error=google_failed&reason=individuals_only`);
      expect(cookieOf(callback, 'i2hub_at')).toBeUndefined();
      expect((await prisma.user.findUnique({ where: { id: org.id } }))?.oauthSub).toBeNull();
      expect((await failedAudit(ip))?.entityId).toBe(org.id);
    });
  });

  describe('an UNVERIFIED Google email', () => {
    it('is refused: nothing is created or linked, no session, and the attempt is audited', async () => {
      const profile = newProfile({ emailVerified: false });

      const { callback, ip } = await signInWithGoogle(profile);

      expect(callback.status).toBe(302);
      expect(callback.headers.location).toBe(`${WEB}/login?error=google_failed&reason=unverified_email`);
      expect(cookieOf(callback, 'i2hub_at')).toBeUndefined();
      expect(cookieOf(callback, 'i2hub_g_pending')).toBeUndefined();
      expect(await prisma.user.count({ where: { email: profile.email } })).toBe(0);
      expect(await prisma.user.count({ where: { oauthSub: profile.sub } })).toBe(0);
      const audit = await failedAudit(ip);
      expect(audit).toMatchObject({ result: 'failure', actorType: 'user' });
      expect(audit?.newValue).toEqual({ provider: 'google', reason: 'unverified_email' });
    });

    it('does not link an existing account either', async () => {
      const existing = await makeUser();
      const { callback } = await signInWithGoogle(
        newProfile({ email: existing.email, emailVerified: false }),
      );
      expect(callback.headers.location).toContain('reason=unverified_email');
      expect((await prisma.user.findUnique({ where: { id: existing.id } }))?.oauthSub).toBeNull();
    });
  });

  describe('cancel and error', () => {
    it('cancelling at Google returns to /login with the cancelled flag', async () => {
      const ip = randomIp();
      const res = await request(app.getHttpServer())
        .get('/api/auth/callback?error=access_denied')
        .set('X-Forwarded-For', ip)
        .expect(302);
      expect(res.headers.location).toBe(`${WEB}/login?error=google_cancelled`);
      expect((await failedAudit(ip))?.newValue).toMatchObject({ reason: 'cancelled' });
    });

    it('any other error from Google returns to /login as a failure', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/auth/callback?error=server_error&error_description=boom')
        .set('X-Forwarded-For', randomIp())
        .expect(302);
      expect(res.headers.location).toBe(`${WEB}/login?error=google_failed&reason=google_error`);
    });

    it('a failed code exchange returns to /login and creates nothing', async () => {
      google.failExchange = true;
      const profile = newProfile();

      const { callback, ip } = await signInWithGoogle(profile);

      expect(callback.headers.location).toBe(`${WEB}/login?error=google_failed&reason=exchange_failed`);
      expect(await prisma.user.count({ where: { email: profile.email } })).toBe(0);
      expect((await failedAudit(ip))?.newValue).toMatchObject({ reason: 'exchange_failed' });
    });
  });

  describe('state: the callback must belong to the browser that started it', () => {
    const stateInvalid = `${WEB}/login?error=google_failed&reason=state_invalid`;

    /** Only the first step: a state is issued and stored, nothing is called back yet. */
    const startOnly = async () => {
      google.profile = newProfile();
      const start = await request(app.getHttpServer())
        .get('/api/auth/google')
        .set('X-Forwarded-For', randomIp());
      return new URL(start.headers.location).searchParams.get('state');
    };

    it('refuses a callback with no state cookie', async () => {
      const state = await startOnly();
      const res = await request(app.getHttpServer())
        .get(`/api/auth/callback?code=c&state=${state}`)
        .set('X-Forwarded-For', randomIp())
        .expect(302);
      expect(res.headers.location).toBe(stateInvalid);
      expect(google.exchangeCode).not.toHaveBeenCalled();
    });

    it('refuses a state cookie that does not match the state in the URL', async () => {
      const state = await startOnly();
      const res = await request(app.getHttpServer())
        .get(`/api/auth/callback?code=c&state=${state}`)
        .set('X-Forwarded-For', randomIp())
        .set('Cookie', 'i2hub_g_state=someone-elses-state')
        .expect(302);
      expect(res.headers.location).toBe(stateInvalid);
      expect(google.exchangeCode).not.toHaveBeenCalled();
    });

    it('refuses a state the server never issued', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/auth/callback?code=c&state=forged-state')
        .set('X-Forwarded-For', randomIp())
        .set('Cookie', 'i2hub_g_state=forged-state')
        .expect(302);
      expect(res.headers.location).toBe(stateInvalid);
    });

    it('refuses a callback with no code', async () => {
      const state = await startOnly();
      const res = await request(app.getHttpServer())
        .get(`/api/auth/callback?state=${state}`)
        .set('X-Forwarded-For', randomIp())
        .set('Cookie', `i2hub_g_state=${state}`)
        .expect(302);
      expect(res.headers.location).toBe(stateInvalid);
      expect(google.exchangeCode).not.toHaveBeenCalled();
    });

    it('refuses a replayed callback: a state works once', async () => {
      const profile = newProfile();
      const ip = randomIp();
      const first = await signInWithGoogle(profile, { ip });
      expect(first.callback.headers.location).toContain('/google/confirm');

      const replay = await request(app.getHttpServer())
        .get(`/api/auth/callback?code=auth-code&state=${first.state}`)
        .set('X-Forwarded-For', randomIp())
        .set('Cookie', `i2hub_g_state=${first.state}`)
        .expect(302);
      expect(replay.headers.location).toBe(stateInvalid);
    });

    it('sends the PKCE verifier that matches the challenge Google was given', async () => {
      const { start } = await signInWithGoogle(newProfile());
      const challenge = new URL(start.headers.location).searchParams.get('code_challenge');
      const { createHash } = await import('node:crypto');
      const calls = google.exchangeCode.mock.calls;
      const sent = calls[calls.length - 1]?.[0];
      expect(sent?.code).toBe('auth-code');
      expect(createHash('sha256').update(sent?.codeVerifier ?? '').digest('base64url')).toBe(challenge);
    });
  });
});
