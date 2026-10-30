// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { describe, expect, it, jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../test/support/integration-gates';
import { AuditModule } from '../audit/audit.module';
import { OTP_PROVIDER } from '../otp/otp.constants';
import type { OtpProvider } from '../otp/otp-provider.interface';
import { POST_TYPE_CODES, POST_TYPES } from '../posts/post-types.constants';
import { PostsModule } from '../posts/posts.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { RedisModule } from '../redis/redis.module';
import { AuthModule } from '../auth/auth.module';
import { SESSION_EXPIRED_MESSAGE } from '../auth/session/session.constants';
import { SessionService } from '../auth/session/session.service';

/**
 * M2-5-PST-02, acceptance checks over real HTTP: the catalog is reachable with
 * no credential at all, the pre-flight only ever answers for the account the
 * session resolved, and naming another account is refused rather than honoured.
 *
 * Runs against Postgres and Redis because the guards, the session and the
 * credit_balances view are the things under test - mocking them would prove
 * nothing about them.
 */
const describeStack = describeWithDatabaseAndRedis(
  'Post catalog and credit pre-flight over HTTP (M2-5-PST-02)',
);

const noOpOtp: OtpProvider = {
  name: 'noop-otp',
  sendEmail: jest.fn(async () => undefined),
  sendSms: jest.fn(async () => undefined),
};

interface Fixture {
  userId: string;
  token: string;
}

describeStack('Post catalog and credit pre-flight over HTTP (M2-5-PST-02)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;
  let sessions: SessionService;

  const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
  const tag = (prefix: string) => `${prefix}-${suffix}`;

  const userIds: string[] = [];
  const orgIds: string[] = [];

  // An individual who has never been credited or charged: no ledger rows at all.
  let virgin: Fixture;
  // +3 dev_seed -> clearly may publish.
  let funded: Fixture;
  // +1 then -1: zero balance WITH rows, which must not read as "missing".
  let spent: Fixture;
  // Organisation admins; their balance is keyed to the organisation, not to them.
  let orgA: Fixture;
  let orgB: Fixture;

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'posts-integration-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        PostsModule,
      ],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(noOpOtp)
      .compile();

    app = moduleRef.createNestApplication();
    // Identical to main.ts. Without this the whitelist would not run at all,
    // so an unknown query parameter would be silently accepted instead of 400.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(REDIS_CLIENT);
    sessions = app.get(SessionService);

    const createUser = async (key: string, accountType: string): Promise<Fixture> => {
      const user = await prisma.user.create({
        data: {
          fullName: `Posts ${key}`,
          firstName: 'Posts',
          email: `${tag(key)}@iihub.test`,
          username: tag(key).toLowerCase().replace(/[^a-z0-9._]/g, '') + '.p',
          consentAt: new Date(),
          accountType,
          accountState: 'active',
          emailVerified: true,
        },
        select: { id: true },
      });
      userIds.push(user.id);
      const session = await sessions.createSession(user.id);
      return { userId: user.id, token: session.accessToken };
    };

    const credit = async (
      accountType: string,
      accountId: string,
      amount: number,
      reason: 'dev_seed' | 'refund',
    ) => {
      // credit_ledger is append-only (the database trigger rejects UPDATE and
      // DELETE), so these rows can never be cleaned up. They key on this run's
      // unique uuid suffix, name accounts that stop existing, and the balance
      // view only ever sums per account - so a row is dead weight, not data
      // that can bleed into another suite.
      await prisma.creditLedger.create({
        data: { accountType, accountId, amount, reason },
        select: { id: true },
      });
    };

    virgin = await createUser('virgin', 'individual');
    funded = await createUser('funded', 'individual');
    spent = await createUser('spent', 'individual');
    orgA = await createUser('orga', 'organization');
    orgB = await createUser('orgb', 'organization');

    await credit('individual', funded.userId, 3, 'dev_seed');
    await credit('individual', spent.userId, 1, 'dev_seed');
    await credit('individual', spent.userId, -1, 'refund');

    const orgRow = async (key: string) => {
      const org = await prisma.organization.create({
        data: {
          legalName: `Org ${key} ${suffix}`,
          domain: tag(`o${key}`) + '.test',
          orgType: 'company',
          status: 'approved',
          verified: true,
        },
        select: { id: true },
      });
      orgIds.push(org.id);
      await prisma.orgMember.create({
        data: { orgId: org.id, userId: key === 'a' ? orgA.userId : orgB.userId, role: 'admin', status: 'active' },
      });
      return org.id;
    };

    const orgAId = await orgRow('a');
    const orgBId = await orgRow('b');
    await credit('organization', orgAId, 5, 'dev_seed');
    void orgBId;
  }, 60000);

  afterAll(async () => {
    // credit_ledger rows deliberately stay: append-only, keyed to this run's
    // uniquely-named accounts which are deleted below, so they cannot affect
    // any other suite.
    await prisma.orgMember.deleteMany({ where: { orgId: { in: orgIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await redis.quit();
    await app.close();
  }, 60000);

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  describe('catalog: reachable with no credential', () => {
    it('serves the catalog to an anonymous caller', async () => {
      const { body } = await api().get('/api/posts/types').expect(200);

      expect(body.types).toHaveLength(15);
      expect(body.domains).toHaveLength(4);
      expect(body.types.map((t: { id: string }) => t.id)).toEqual([
        ...POST_TYPE_CODES,
      ]);
    });

    it('offers exactly the codes the database CHECK allows', async () => {
      const { body } = await api().get('/api/posts/types').expect(200);
      const ids: string[] = body.types.map((t: { id: string }) => t.id);

      expect(ids).toHaveLength(15);
      expect(new Set(ids).size).toBe(15);
      expect(ids).toEqual(POST_TYPES.map((type) => type.id));
    });

    it('gives every type a label and a domain that exists', async () => {
      const { body } = await api().get('/api/posts/types').expect(200);
      const domainIds = new Set(
        body.domains.map((d: { id: string }) => d.id),
      ) as Set<string>;

      for (const type of body.types) {
        expect(typeof type.label).toBe('string');
        expect(type.label.length).toBeGreaterThan(0);
        expect(domainIds.has(type.domain)).toBe(true);
        // The stored code must never leak a display label.
        expect(type.id).not.toContain(' ');
        expect(type.id).not.toContain('/');
      }
    });
  });

  describe('pre-flight: 401 without a usable session', () => {
    it('refuses an anonymous caller', async () => {
      const { body } = await api()
        .get('/api/posts/credits/pre-flight')
        .expect(401);

      expect(body).toEqual({ message: SESSION_EXPIRED_MESSAGE });
    });

    it('refuses a forged token', async () => {
      await api()
        .get('/api/posts/credits/pre-flight')
        .set(bearer('not-a-real-token'))
        .expect(401);
    });
  });

  describe('pre-flight: the balance belongs to the caller', () => {
    it('reports 0 and an explicit zero-credit state for a brand-new account', async () => {
      const { body } = await api()
        .get('/api/posts/credits/pre-flight')
        .set(bearer(virgin.token))
        .expect(200);

      // No ledger rows at all: the view returns nothing, and that must still
      // come back as 0 rather than null/undefined.
      expect(body.balance).toBe(0);
      expect(body.canPublish).toBe(false);
      expect(body.reason).toBe('INSUFFICIENT_CREDITS');
      expect(body.accountType).toBe('individual');
    });

    it('reports a funded account as able to publish', async () => {
      const { body } = await api()
        .get('/api/posts/credits/pre-flight')
        .set(bearer(funded.token))
        .expect(200);

      expect(body.balance).toBe(3);
      expect(body.canPublish).toBe(true);
      expect(body.reason).toBeNull();
    });

    it('reports 0 for an account that has rows summing to zero', async () => {
      const { body } = await api()
        .get('/api/posts/credits/pre-flight')
        .set(bearer(spent.token))
        .expect(200);

      // Distinguishes "broke" from "never had a row": both are 0, and neither
      // may surface as undefined.
      expect(body.balance).toBe(0);
      expect(body.canPublish).toBe(false);
      expect(body.reason).toBe('INSUFFICIENT_CREDITS');
    });

    it('never leaks one individual balance to another', async () => {
      const fundedBody = (await api()
        .get('/api/posts/credits/pre-flight')
        .set(bearer(funded.token))
        .expect(200)).body;

      const virginBody = (await api()
        .get('/api/posts/credits/pre-flight')
        .set(bearer(virgin.token))
        .expect(200)).body;

      expect(fundedBody.balance).toBe(3);
      expect(virginBody.balance).toBe(0);
      expect(virginBody).not.toHaveProperty('userId');
    });
  });

  describe('pre-flight: organisation balances stay separate', () => {
    it('answers for the organisation the admin runs, not the person', async () => {
      const { body } = await api()
        .get('/api/posts/credits/pre-flight')
        .set(bearer(orgA.token))
        .expect(200);

      expect(body.accountType).toBe('organization');
      // 5 was credited to the organisation row; the admin has no personal row.
      expect(body.balance).toBe(5);
      expect(body.canPublish).toBe(true);
    });

    it('keeps a second organisation at zero', async () => {
      const { body } = await api()
        .get('/api/posts/credits/pre-flight')
        .set(bearer(orgB.token))
        .expect(200);

      expect(body.accountType).toBe('organization');
      expect(body.balance).toBe(0);
      expect(body.canPublish).toBe(false);
    });
  });

  describe('pre-flight: a client-supplied account is refused', () => {
    it('rejects an attempt to name another account id', async () => {
      await api()
        .get('/api/posts/credits/pre-flight')
        .query({ accountId: funded.userId })
        .set(bearer(virgin.token))
        .expect(400);
    });

    it('rejects an attempt to supply a balance', async () => {
      await api()
        .get('/api/posts/credits/pre-flight')
        .query({ balance: '999999' })
        .set(bearer(virgin.token))
        .expect(400);
    });

    it('rejects an attempt to supply an account type', async () => {
      await api()
        .get('/api/posts/credits/pre-flight')
        .query({ accountType: 'organization' })
        .set(bearer(virgin.token))
        .expect(400);
    });

    it('rejects any other unexpected query parameter', async () => {
      await api()
        .get('/api/posts/credits/pre-flight')
        .query({ utm_source: 'email' })
        .set(bearer(virgin.token))
        .expect(400);
    });

    it('applies the same rule to the public catalog', async () => {
      await api()
        .get('/api/posts/types')
        .query({ accountId: funded.userId })
        .expect(400);
    });
  });
});
