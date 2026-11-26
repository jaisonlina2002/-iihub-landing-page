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
import { ORG_MESSAGES } from './org-registration.constants';
import { REGISTRATION_MESSAGES } from './registration.constants';

const describeStack = describeWithDatabaseAndRedis('Organisation sign-up');

// These tests each drive a full bcrypt cost-12 sign-up plus DB transaction -
// on a busy dev box that legitimately takes far longer than Jest' 15s default.
jest.setTimeout(60_000);

/**
 * M2-4-06 end to end over HTTP: real controllers, guards, ValidationPipe,
 * OtpService, Redis and Postgres. Only the CPaaS provider is replaced, so no
 * real email is sent and the test can read the code.
 */
describeStack('Organisation sign-up and sign-in (HTTP)', () => {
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
    [...outbox].reverse().find((m) => m.to === to && m.channel === 'email')?.code;

  // The per-IP rate limits (5 sign-ups/hour, login) share Redis keys with the
  // individual sign-up spec, which runs in a parallel worker. Every request
  // here arrives from its own client address (trust proxy + X-Forwarded-For)
  // so neither spec can fill or clear the other's bucket.
  const randomIp = () =>
    `10.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;
  const http = () => {
    const server = app.getHttpServer();
    return {
      post: (url: string) => request(server).post(url).set('X-Forwarded-For', randomIp()),
      get: (url: string) => request(server).get(url).set('X-Forwarded-For', randomIp()),
    };
  };

  const newDomain = () => `org-${randomUUID().slice(0, 12)}.test`;
  const newMobile = () =>
    `9${Math.floor(Math.random() * 1e9)
      .toString()
      .padStart(9, '0')}`;
  const PASSWORD = 'Password@123';

  const orgSignUp = (overrides: Record<string, unknown> = {}) => {
    const domain = newDomain();
    return http()
      .post('/api/auth/org/register')
      .send({
        organisationName: `Acme ${randomUUID().slice(0, 8)}`,
        organisationType: 'startup',
        contactPersonName: 'Asha Rao',
        designation: 'Founder',
        email: `asha@${domain}`,
        mobile: newMobile(),
        website: `https://${domain}`,
        password: PASSWORD,
        acceptTerms: true,
        ...overrides,
      });
  };

  const orgLogin = (identifier: string, password = PASSWORD) =>
    http()
      .post('/api/auth/org/login')
      .send({ email: identifier, password });

  const verify = (identifier: string, otp: string) =>
    http().post('/api/auth/otp/verify').send({ identifier, otp });

  /** Sign up and verify in one go; returns the work email used. */
  const registeredAndVerified = async (overrides: Record<string, unknown> = {}) => {
    const domain = newDomain();
    const email = `owner@${domain}`;
    await orgSignUp({ email, ...overrides }).expect(201);
    await verify(email, codeSentTo(email) as string).expect(201);
    return email;
  };

  const userByEmail = (email: string) => prisma.user.findUnique({ where: { email } });
  const orgByDomain = (domain: string) =>
    prisma.organization.findFirst({ where: { domain }, include: { members: true } });

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'org-sign-up-spec-secret';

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
    app.getHttpAdapter().getInstance().set('trust proxy', true);
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(REDIS_CLIENT);
  }, 60000);

  afterAll(async () => {
    await redis.quit();
    await app.close();
  });

  describe('POST /api/auth/org/register', () => {
    it('creates the admin, the organisation and the admin link, and sends the code', async () => {
      const domain = newDomain();
      const email = `Asha.Rao@${domain.toUpperCase()}`;
      const mobile = newMobile();

      await orgSignUp({
        email,
        mobile,
        organisationType: 'sme',
        website: `https://www.${domain}`,
      }).expect(201, { message: 'Verification code sent', verification: 'sent' });

      const user = await userByEmail(email.toLowerCase());
      expect(user).toMatchObject({
        accountType: 'organization',
        accountState: 'pending_verification',
        accountRole: [],
        emailVerified: false,
        firstName: 'Asha',
        lastName: 'Rao',
        fullName: 'Asha Rao',
        phone: `+91${mobile}`,
      });
      expect(user?.username).toMatch(/^[a-z][a-z0-9._]{2,29}$/);

      const org = await orgByDomain(domain);
      expect(org).toMatchObject({
        domain,
        orgType: 'sme',
        status: 'pending_approval',
        verified: false,
        website: `https://www.${domain}`,
        createdBy: user?.id,
      });
      expect(org?.members).toHaveLength(1);
      expect(org?.members[0]).toMatchObject({
        userId: user?.id,
        role: 'admin',
        status: 'active',
        designation: 'Founder',
      });

      expect(codeSentTo(email.toLowerCase())).toMatch(/^\d{6}$/);
      const audit = await prisma.auditLog.findFirst({
        where: { entityId: org?.id, action: 'org_register' },
      });
      expect(audit).toMatchObject({ actorId: user?.id, result: 'success' });
    });

    // M2-4-06 step 1: the form value IS the stored value - no mapping layer.
    it.each([
      'startup',
      'sme',
      'enterprise',
      'government',
      'ngo',
      'incubator',
      'industry_body',
      'other',
    ])('category %s is stored verbatim in org_type', async (formType) => {
      const domain = newDomain();
      await orgSignUp({ organisationType: formType, email: `a@${domain}` }).expect(201);
      expect((await orgByDomain(domain))?.orgType).toBe(formType);
    });

    /** The organisation the admin behind this email created. */
    const orgOf = async (email: string) => {
      const user = await userByEmail(email.toLowerCase());
      return user ? prisma.organization.findFirst({ where: { createdBy: user.id } }) : null;
    };

    it.each([
      'someone@gmail.com',
      'someone@GMAIL.com',
      'someone@mail.yahoo.com',
      'someone@outlook.com',
      'someone@icloud.com',
      'someone@mailinator.com',
    ])('open sign-up: free or throw-away mailbox %s registers, recording no domain', async (base) => {
      const [local, host] = base.split('@');
      const email = `${local}-${randomUUID().slice(0, 8)}@${host}`;
      await orgSignUp({ email }).expect(201);

      const org = await orgOf(email);
      expect(org).not.toBeNull();
      expect(org?.domain).toBeNull();
    });

    describe('test mailbox domains', () => {
      const previous = { ...process.env };
      afterEach(() => {
        process.env.TEST_EMAIL_DOMAINS = previous.TEST_EMAIL_DOMAINS;
        process.env.APP_ENV = previous.APP_ENV;
        if (previous.TEST_EMAIL_DOMAINS === undefined) delete process.env.TEST_EMAIL_DOMAINS;
        if (previous.APP_ENV === undefined) delete process.env.APP_ENV;
      });

      it('yopmail registers with no domain by default (it is a disposable inbox)', async () => {
        delete process.env.TEST_EMAIL_DOMAINS;
        const email = `t-${randomUUID().slice(0, 8)}@yopmail.com`;
        await orgSignUp({ email }).expect(201);
        expect((await orgOf(email))?.domain).toBeNull();
      });

      it('is recorded per mailbox when the environment allows it', async () => {
        process.env.TEST_EMAIL_DOMAINS = 'yopmail.com';
        delete process.env.APP_ENV;
        const first = `first-${randomUUID().slice(0, 8)}@yopmail.com`;
        const second = `second-${randomUUID().slice(0, 8)}@yopmail.com`;

        await orgSignUp({ email: first }).expect(201);
        await orgSignUp({ email: second }).expect(201);

        expect(await orgByDomain(`${first.split('@')[0]}.yopmail.com`)).not.toBeNull();
        expect(await orgByDomain('yopmail.com')).toBeNull();
        // The same mailbox cannot register twice: one email, one account.
        const again = await orgSignUp({ email: first }).expect(409);
        expect(again.body.message).toBe(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
      });

      it('records no domain in production even if the setting leaks in', async () => {
        process.env.TEST_EMAIL_DOMAINS = 'yopmail.com';
        process.env.APP_ENV = 'production';
        const email = `t-${randomUUID().slice(0, 8)}@yopmail.com`;
        await orgSignUp({ email }).expect(201);
        expect((await orgOf(email))?.domain).toBeNull();
      });
    });

    it('a domain that only looks like a free-mail name is recorded as a work domain', async () => {
      const domain = `notgmail-${randomUUID().slice(0, 8)}.com`;
      await orgSignUp({ email: `a@${domain}` }).expect(201);
      expect(await orgByDomain(domain)).not.toBeNull();
    });

    it('several organisations may share a domain', async () => {
      const domain = newDomain();
      await orgSignUp({ email: `first@${domain}` }).expect(201);
      await orgSignUp({ email: `second@${domain.toUpperCase()}` }).expect(201);

      expect(await prisma.organization.count({ where: { domain: { equals: domain, mode: 'insensitive' } } })).toBe(2);
    });

    it('a domain an institution already has is no obstacle', async () => {
      const domain = newDomain();
      const institution = await prisma.institution.create({
        data: { name: `College ${domain}`, type: 'college', domain },
      });
      try {
        await orgSignUp({ email: `a@${domain}` }).expect(201);
      } finally {
        await prisma.institution.delete({ where: { institutionId: institution.institutionId } });
      }
    });

    it('two simultaneous sign-ups on one domain both succeed', async () => {
      const domain = newDomain();
      const results = await Promise.all([
        orgSignUp({ email: `a@${domain}` }),
        orgSignUp({ email: `b@${domain}` }),
      ]);

      expect(results.map((r) => r.status)).toEqual([201, 201]);
      expect(await prisma.organization.count({ where: { domain } })).toBe(2);
    });

    it('the same name is allowed and leaves a flag for review', async () => {
      const organisationName = `Same Name ${randomUUID().slice(0, 8)}`;
      await orgSignUp({ organisationName }).expect(201);
      const domain = newDomain();
      await orgSignUp({ organisationName: organisationName.toUpperCase(), email: `x@${domain}` }).expect(201);

      const org = await orgByDomain(domain);
      const flag = await prisma.auditLog.findFirst({
        where: { entityId: org?.id, action: 'org_duplicate_name_flag' },
      });
      expect(flag).not.toBeNull();

      // Both get a page link, and the second one is numbered, not refused.
      const first = await prisma.organization.findFirst({
        where: { legalName: organisationName },
        select: { slug: true },
      });
      expect(first?.slug).toMatch(/^same-name-[0-9a-f]{8}$/);
      expect(org?.slug).toBe(`${first?.slug}-2`);
    });

    it('gives a new organisation and a new institute a public page link', async () => {
      const orgDomain = newDomain();
      await orgSignUp({ organisationName: 'Page Link Labs Pvt. Ltd.', email: `a@${orgDomain}` }).expect(201);
      expect((await orgByDomain(orgDomain))?.slug).toMatch(/^page-link-labs-pvt-ltd(-[0-9a-f]{6,12})?$/);

      const collegeDomain = newDomain();
      await orgSignUp({
        organisationName: 'Page Link College',
        organisationType: 'college',
        email: `dean@${collegeDomain}`,
      }).expect(201);
      const college = await prisma.institution.findFirst({ where: { domain: collegeDomain } });
      expect(college?.slug).toMatch(/^page-link-college(-[0-9a-f]{6,12})?$/);
    });

    it('re-using an existing account email -> 409', async () => {
      const domain = newDomain();
      const email = `a@${domain}`;
      await orgSignUp({ email }).expect(201);

      const res = await orgSignUp({ email, organisationName: 'Another' }).expect(409);

      expect(res.body.message).toBe(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
    });

    it('re-using a mobile number -> 409 with the mobile message', async () => {
      const mobile = newMobile();
      await orgSignUp({ mobile }).expect(201);

      const res = await orgSignUp({ mobile }).expect(409);

      expect(res.body.message).toBe(REGISTRATION_MESSAGES.DUPLICATE_MOBILE);
    });

    it.each(['college', 'research_institute'])(
      'a %s is stored as an institution with its admin, and an organisation row is NOT created',
      async (organisationType) => {
        const domain = newDomain();
        const email = `dean@${domain}`;
        await orgSignUp({ organisationType, email }).expect(201);

        expect(await orgByDomain(domain)).toBeNull();
        const user = await userByEmail(email);
        expect(user).toMatchObject({ accountType: 'institution', accountState: 'pending_verification' });
        const institution = await prisma.institution.findFirst({
          where: { domain },
          include: { members: true },
        });
        expect(institution).toMatchObject({
          type: organisationType,
          status: 'pending_approval',
          contactEmail: email,
        });
        expect(institution?.members).toHaveLength(1);
        expect(institution?.members[0]).toMatchObject({
          userId: user?.id,
          role: 'admin',
          status: 'active',
          designation: 'Founder',
        });
      },
    );

    it.each([
      ['an unknown property', { accountRole: 'student' }],
      ['unchecked terms', { acceptTerms: false }],
      ['a weak password', { password: 'password' }],
      ['a bad mobile', { mobile: '12345' }],
      ['a bad email', { email: 'not-an-email' }],
      ['an unknown organisation type', { organisationType: 'cult' }],
      ['a website without a scheme', { website: 'acme.com' }],
      ['a one-letter name', { organisationName: 'A' }],
    ])('%s -> 400', async (_label, overrides) => {
      await orgSignUp(overrides).expect(400);
    });

    it('a blank website is the same as none', async () => {
      const domain = newDomain();
      await orgSignUp({ email: `a@${domain}`, website: '  ' }).expect(201);
      expect((await orgByDomain(domain))?.website).toBeNull();
    });
  });

  describe('email-code verification', () => {
    it('a correct code approves the organisation, activates the admin and signs them in', async () => {
      const domain = newDomain();
      const email = `a@${domain}`;
      await orgSignUp({ email }).expect(201);

      const res = await verify(email, codeSentTo(email) as string).expect(201);

      expect(res.body).toMatchObject({ accountState: 'active', user: { email } });
      expect(String(res.headers['set-cookie'])).toContain('i2hub_at=');
      expect(await userByEmail(email)).toMatchObject({
        accountState: 'active',
        emailVerified: true,
        accountType: 'organization',
      });
      const org = await orgByDomain(domain);
      expect(org?.status).toBe('approved');
      const event = await prisma.auditLog.findFirst({
        where: { entityId: org?.id, action: 'org_domain_verified' },
      });
      expect(event).toMatchObject({ result: 'success' });
    });

    it('a wrong code leaves the organisation pending', async () => {
      const domain = newDomain();
      const email = `a@${domain}`;
      await orgSignUp({ email }).expect(201);
      const real = codeSentTo(email);

      await verify(email, real === '000000' ? '111111' : '000000').expect(401);

      expect((await orgByDomain(domain))?.status).toBe('pending_approval');
      expect((await userByEmail(email))?.accountState).toBe('pending_verification');
    });
  });

  describe('institute (college) on the same door', () => {
    const instituteSignUp = (domain: string) =>
      orgSignUp({
        organisationType: 'college',
        organisationName: `College ${randomUUID().slice(0, 8)}`,
        email: `dean@${domain}`,
      });

    it('a correct code approves the institution and signs the admin in', async () => {
      const domain = newDomain();
      const email = `dean@${domain}`;
      await instituteSignUp(domain).expect(201);

      await verify(email, codeSentTo(email) as string).expect(201);

      const institution = await prisma.institution.findFirst({ where: { domain } });
      expect(institution?.status).toBe('approved');
      const event = await prisma.auditLog.findFirst({
        where: { entityId: institution?.institutionId, action: 'org_domain_verified' },
      });
      expect(event).toMatchObject({ result: 'success', entityType: 'institution' });
    });

    it('is refused on the organisation door until verified (generic 401)', async () => {
      const domain = newDomain();
      await instituteSignUp(domain).expect(201);
      await orgLogin(`dean@${domain}`).expect(401);
    });

    it('an approved institute admin signs in on the organisation door', async () => {
      const domain = newDomain();
      const email = `dean@${domain}`;
      await instituteSignUp(domain).expect(201);
      await verify(email, codeSentTo(email) as string).expect(201);

      const res = await orgLogin(email).expect(200);

      expect(res.body.user).toMatchObject({ email, accountType: 'institution' });
      expect(String(res.headers['set-cookie'])).toContain('i2hub_at=');
    });

    it('the member sign-in refuses an institute admin with the portal hint and no session', async () => {
      const domain = newDomain();
      const email = `dean@${domain}`;
      await instituteSignUp(domain).expect(201);
      await verify(email, codeSentTo(email) as string).expect(201);

      const res = await http()
        .post('/api/auth/login')
        .send({ email, password: PASSWORD })
        .expect(403);

      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('a suspended institution cannot sign in', async () => {
      const domain = newDomain();
      const email = `dean@${domain}`;
      await instituteSignUp(domain).expect(201);
      await verify(email, codeSentTo(email) as string).expect(201);
      await prisma.institution.updateMany({ where: { domain }, data: { status: 'suspended' } });

      await orgLogin(email).expect(401);
    });
  });

  describe('POST /api/auth/org/login', () => {
    it('is refused before the email is verified (generic 401)', async () => {
      const email = `a@${newDomain()}`;
      await orgSignUp({ email }).expect(201);

      const res = await orgLogin(email).expect(401);

      expect(res.body).toEqual({ statusCode: 401, message: 'Invalid email or password' });
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('signs an approved organisation admin in by email and by username', async () => {
      const email = await registeredAndVerified();

      const byEmail = await orgLogin(email).expect(200);
      expect(byEmail.body).toMatchObject({
        tokenType: 'Bearer',
        user: { email, accountType: 'organization' },
      });
      expect(String(byEmail.headers['set-cookie'])).toContain('i2hub_at=');
      expect(String(byEmail.headers['set-cookie'])).toContain('i2hub_rt=');

      const username = (await userByEmail(email))?.username as string;
      await orgLogin(username).expect(200);
      await orgLogin(email.toUpperCase()).expect(200);
    });

    it('the session belongs to an organisation admin (GET /api/auth/me)', async () => {
      const email = await registeredAndVerified();
      const login = await orgLogin(email).expect(200);

      const me = await http()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${login.body.accessToken}`)
        .expect(200);

      expect(me.body).toMatchObject({ email, accountType: 'organization', accountState: 'active' });
    });

    it('wrong password and unknown email give the identical 401', async () => {
      const email = await registeredAndVerified();

      const wrong = await orgLogin(email, 'Wrong@12345').expect(401);
      const unknown = await orgLogin(`nobody@${newDomain()}`).expect(401);

      expect(wrong.body).toEqual(unknown.body);
      expect(wrong.headers['set-cookie']).toBeUndefined();
    });

    it('a member account with the right password -> 403 and no session', async () => {
      const email = `member-${randomUUID()}@iihub.test`;
      await http()
        .post('/api/auth/register')
        .send({
          firstName: 'Mem',
          email,
          mobile: newMobile(),
          password: PASSWORD,
          acceptTerms: true,
        })
        .expect(201);
      await verify(email, codeSentTo(email) as string).expect(201);

      const res = await orgLogin(email).expect(403);

      expect(res.body.message).toBe(ORG_MESSAGES.WRONG_PORTAL);
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('a member account with a WRONG password gets the plain 401, not the portal hint', async () => {
      const email = `member-${randomUUID()}@iihub.test`;
      await http()
        .post('/api/auth/register')
        .send({
          firstName: 'Mem',
          email,
          mobile: newMobile(),
          password: PASSWORD,
          acceptTerms: true,
        })
        .expect(201);
      await verify(email, codeSentTo(email) as string).expect(201);

      await orgLogin(email, 'Wrong@12345').expect(401);
    });

    it('a suspended organisation cannot sign in', async () => {
      const email = await registeredAndVerified();
      const user = await userByEmail(email);
      const member = await prisma.orgMember.findFirst({ where: { userId: user?.id } });
      await prisma.organization.update({
        where: { id: member?.orgId },
        data: { status: 'suspended' },
      });

      await orgLogin(email).expect(401);
    });

    it('five wrong passwords lock the account (429)', async () => {
      const email = await registeredAndVerified();

      for (let i = 0; i < 4; i += 1) await orgLogin(email, 'Wrong@12345').expect(401);
      await orgLogin(email, 'Wrong@12345').expect(429);
      await orgLogin(email).expect(429);
    });
  });
});
