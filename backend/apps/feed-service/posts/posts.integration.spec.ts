// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';

import { describe, expect, it, jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { PDF, MIME } from '../../../test/support/attachment-fixtures';
import type { Prisma } from '../../../libs/database/generated/prisma/client';
import { AuditModule } from '../../../libs/audit/audit.module';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { OTP_PROVIDER } from '../../identity-service/otp/otp.constants';
import type { OtpProvider } from '../../identity-service/otp/otp-provider.interface';
import { POST_TYPE_CODES, POST_TYPES } from './post-types.constants';
import { PostsModule } from './posts.module';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RedisModule } from '../../../libs/cache/redis.module';
import { MALWARE_SCANNER } from '../../../libs/storage/malware-scanner';
import { AuthModule } from '../../identity-service/auth/auth.module';
import { FORBIDDEN_MESSAGE } from '../../identity-service/auth/rbac/rbac.constants';
import { SESSION_EXPIRED_MESSAGE } from '../../identity-service/auth/session/session.constants';
import { SessionService } from '../../identity-service/auth/session/session.service';
import { ATTACHMENT_UPLOAD } from '../../post-service/post/attachments/attachment-policy';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from '../../notification-service/notifications/notification.store';
/**
 * M2-5-PST-02, acceptance checks over real HTTP: the catalog is reachable with
 * no credential at all, the check only ever answers for the account the
 * session resolved, and naming another account is refused rather than honoured.
 *
 * Runs against Postgres and Redis because the guards, the session and the
 * credit_balances view are the things under test - mocking them would prove
 * nothing about them.
 */
const describeStack = describeWithDatabaseAndRedis(
  'Post catalog and credit check over HTTP (M2-5-PST-02)',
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

describeStack('Post catalog and credit check over HTTP (M2-5-PST-02)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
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
  // 55 rows: enough to prove the response cap (50) and the offset window.
  let pager: Fixture;
  // The publish ledger row needs a real published post, and the post's author
  // row cannot be deleted while the append-only ledger points at the post.
  // This account owns that one quarantined post and is not deleted.
  let wallpub: Fixture;
  // Feed fixtures (M2-5-PST-09): feedUserA writes published posts feedUserB
  // must see. fedatt owns the one post that carries an attachment and a
  // publish ledger row, so like `wallpub` it is quarantined (kept), not
  // deleted - the ledger rows that point at its post cannot be removed.
  let feedUserA: Fixture;
  let feedUserB: Fixture;
  let fedatt: Fixture;
  /** Feed posts this run created that afterAll hard-deletes (no ledger row). */
  const feedPostIds: string[] = [];
  /**
   * Creates a published feed fixture and queues it for afterAll's cleanup.
   * Describe-scoped (not inside beforeAll) so later tests - the account=mine
   * keyset walk - can add posts of their own.
   */
  const feedPost = async (data: Prisma.PostUncheckedCreateInput) => {
    const created = await prisma.post.create({ data, select: { id: true } });
    feedPostIds.push(created.id);
    return created;
  };
  /** The quarantine post's attachment, for the clean-scan download refusal. */
  let attachPostId: string;
  let attachAttachmentId: string;
  // Signed in as an organisation/institution account that runs neither body:
  // the contract's 403, because there is no balance that could be reported.
  let orphanOrg: Fixture;
  let orphanInstitution: Fixture;

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'posts-integration-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        NotificationsModule,
        RedisModule,
        AuthModule,
        PostsModule,
      ],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(noOpOtp)
      // The app is bound to the local-testing scan simulation, which clears
      // every upload. This suite checks the other half of the contract - an
      // attachment that has NOT been cleared is never served - so it holds
      // its uploads in quarantine with a scanner that gives no verdict. The
      // stream is released, exactly as the real scanner does.
      .overrideProvider(MALWARE_SCANNER)
      .useValue({
        scan: async (content: Readable) => {
          content.destroy();
          return 'unavailable';
        },
      })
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

    notes = notificationsTable(app.get(NotificationStore, { strict: false }));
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
      createdAt?: Date,
    ) => {
      // credit_ledger is append-only (the database trigger rejects UPDATE and
      // DELETE), so these rows can never be cleaned up. They key on this run's
      // unique uuid suffix, name accounts that stop existing, and the balance
      // view only ever sums per account - so a row is dead weight, not data
      // that can bleed into another suite.
      await prisma.creditLedger.create({
        data: { accountType, accountId, amount, reason, createdAt },
        select: { id: true },
      });
    };

    virgin = await createUser('virgin', 'individual');
    funded = await createUser('funded', 'individual');
    spent = await createUser('spent', 'individual');
    orgA = await createUser('orga', 'organization');
    orgB = await createUser('orgb', 'organization');
    pager = await createUser('pager', 'individual');
    orphanOrg = await createUser('orphanorg', 'organization');
    orphanInstitution = await createUser('orphaninst', 'institution');

    // funded's grant is stamped BEFORE its publish so the history test can say
    // exactly which row is newest rather than trusting clock ordering.
    await credit('individual', funded.userId, 3, 'dev_seed', new Date(Date.UTC(2026, 0, 1, 0, 0, 0)));
    await credit('individual', spent.userId, 1, 'dev_seed');
    await credit('individual', spent.userId, -1, 'refund');

    // The wallet history orders rows newest first per createdAt; the default
    // now() would put them all on the same millisecond, so each row carries
    // an explicit staggered timestamp (a dev_seed grant never will, but the
    // test says what the order must be rather than hoping arrival order
    // matches clock resolution).
    const pagedRows = 55;
    for (let i = 0; i < pagedRows; i++) {
      await prisma.creditLedger.create({
        data: {
          accountType: 'individual',
          accountId: pager.userId,
          amount: 1,
          reason: 'dev_seed',
          createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)),
        },
        select: { id: true },
      });
    }

    // A publish row: the ledger only allows reason 'publish' with amount -1
    // on the post's own account for a published post - so a real post row
    // backs it, authored by a dedicated quarantine account (`wallpub`, see
    // afterAll). This is the row the wallet renders as "-1 Published a post".
    wallpub = await createUser('wallpub', 'individual');
    const publishedPost = await prisma.post.create({
      data: {
        authorId: wallpub.userId,
        postType: 'ug_stem_project',
        status: 'published',
        title: 'My project',
        body: 'A long enough description.',
        accountType: 'individual',
        accountId: funded.userId,
        publishedAt: new Date(Date.UTC(2026, 0, 2, 0, 0, 0)),
      },
      select: { id: true },
    });
    await prisma.creditLedger.create({
      data: {
        accountType: 'individual',
        accountId: funded.userId,
        amount: -1,
        reason: 'publish',
        postId: publishedPost.id,
        createdAt: new Date(Date.UTC(2026, 0, 2, 0, 0, 0)),
      },
      select: { id: true },
    });

    // The org admin also holds a personal row: it must never appear in the
    // organisation's history the admin is shown.
    await credit('individual', orgA.userId, 9, 'dev_seed');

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

    // ----- Feed fixtures (M2-5-PST-09) -------------------------------------
    // Everything here except the attachment post is hard-deleted in afterAll
    // (feedPost pushes to feedPostIds). An account's published posts carry
    // no ledger row when created directly, so the FK does not block removal.
    feedUserA = await createUser('feda', 'individual');
    feedUserB = await createUser('fedb', 'individual');
    await prisma.user.update({
      where: { id: feedUserA.userId },
      data: { avatarUrl: `https://cdn.iihub.test/feed-a-${suffix}.png` },
    });

    // Staggered around *now* (future offsets), so this run's posts sit on top
    // of older published posts that accumulate in the test database.
    await feedPost({
      authorId: feedUserA.userId,
      accountType: 'individual',
      accountId: feedUserA.userId,
      postType: 'hackathon',
      status: 'published',
      title: `Hack ${suffix}`,
      body: 'A'.repeat(400),
      // Comma-joined tags as the create page saves them, the type's own fields,
      // and values the feed must never pass on (a number, an object, blank text).
      details: {
        tags: 'ev,ct',
        mode: 'Hybrid',
        prize: '5,00,000',
        registerLink: 'https://hack.example/register',
        headcount: 40,
        nested: { a: 1 },
        blank: '   ',
        long: 'x'.repeat(500),
      },
      publishedAt: new Date(Date.now() + 2 * 3600_000),
    });
    await feedPost({
      authorId: feedUserA.userId,
      accountType: 'individual',
      accountId: feedUserA.userId,
      postType: 'research_paper',
      status: 'published',
      title: `Paper ${suffix}`,
      body: 'A short published body.',
      details: { tags: ['ai', 'ml'] },
      publishedAt: new Date(Date.now() + 1 * 3600_000),
    });
    await feedPost({
      authorId: orgA.userId,
      accountType: 'organization',
      accountId: orgAId,
      postType: 'funding_opportunity',
      status: 'published',
      title: `Grant call ${suffix}`,
      body: "An organisation's grant call.",
      publishedAt: new Date(Date.now() + 3 * 3600_000),
    });
    await feedPost({
      authorId: feedUserA.userId,
      accountType: 'individual',
      accountId: feedUserA.userId,
      postType: 'hackathon',
      status: 'draft',
      title: `Draft ${suffix}`,
      body: 'Nobody may see a draft in the feed.',
    });
    await feedPost({
      authorId: feedUserA.userId,
      accountType: 'individual',
      accountId: feedUserA.userId,
      postType: 'hackathon',
      status: 'published',
      title: `Deleted ${suffix}`,
      body: 'A published post thrown away.',
      publishedAt: new Date(Date.now() + 90 * 60_000),
      deletedAt: new Date(),
    });

    // The attachment-bearing post goes through the real API: as the owner,
    // create a draft, upload a PDF, then publish (which writes the ledger row
    // that makes this post undeletable - hence its own `fedatt` account).
    fedatt = await createUser('fedatt', 'individual');
    await credit('individual', fedatt.userId, 1, 'dev_seed');
    const created = await api()
      .post('/api/posts/drafts')
      .set(bearer(fedatt.token))
      .send({ postType: 'hackathon', title: 'Feed attach', body: 'A post with a file.' })
      .expect(201);
    const draftId = created.body.post.id as string;
    const uploaded = await api()
      .post(`/api/posts/${draftId}/attachments`)
      .set(bearer(fedatt.token))
      .attach(ATTACHMENT_UPLOAD.FIELD, PDF, { filename: 'blueprint.pdf', contentType: MIME.pdf })
      .expect(201);
    attachAttachmentId = uploaded.body.attachment.id as string;
    attachPostId = ((
      await api()
        .post(`/api/posts/${draftId}/publish`)
        .set(bearer(fedatt.token))
        .expect(200)
    ).body.post.id) as string;
  }, 60000);

  afterAll(async () => {
    // credit_ledger rows deliberately stay: append-only, keyed to this run's
    // uniquely-named accounts, so they cannot affect any other suite. Every
    // published post backed by a ledger row (and its author) also stays,
    // because deleting the post would violate credit_ledger_post_id_fkey and
    // the ledger rows that point at it cannot be removed (DB trigger):
    //   wallpub - the wall-publish fixture,
    //   fedatt  - its attach post (M2-5-PST-09 feed fixtures),
    //   orgA    - the organisation draft test publishes its draft and charges
    //             the org, so that post is ledger-backed too; its author can
    //             only go once the post does, which it cannot.
    // Everything deleteable is deleted below, including the run's feed posts,
    // so published posts never accumulate across runs.
    await prisma.post.deleteMany({
      where: { id: { in: feedPostIds.filter((id) => id !== attachPostId) } },
    });
    await prisma.orgMember.deleteMany({ where: { orgId: { in: orgIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    // Likes, comments and publishes now notify their author; those rows point at the users.
    await notes.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({
      where: {
        id: {
          in: userIds.filter(
            (id) =>
              id !== wallpub.userId && id !== fedatt.userId && id !== orgA.userId,
          ),
        },
      },
    });
    await redis.quit();
    await app.close();
  }, 60000);

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  describe('catalog: reachable with no credential', () => {
    it('serves the catalog to an anonymous caller', async () => {
      const { body } = await api().get('/api/posts/types').expect(200);

      expect(body.types).toHaveLength(17);
      expect(body.domains).toHaveLength(4);
      expect(body.types.map((t: { id: string }) => t.id)).toEqual([
        ...POST_TYPE_CODES,
      ]);
    });

    it('offers exactly the codes the database CHECK allows', async () => {
      const { body } = await api().get('/api/posts/types').expect(200);
      const ids: string[] = body.types.map((t: { id: string }) => t.id);

      expect(ids).toHaveLength(17);
      expect(new Set(ids).size).toBe(17);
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

  describe('credit check: 401 without a usable session', () => {
    it('refuses an anonymous caller', async () => {
      const { body } = await api()
        .get('/api/posts/credits/check')
        .expect(401);

      expect(body).toEqual({ message: SESSION_EXPIRED_MESSAGE });
    });

    it('refuses a forged token', async () => {
      await api()
        .get('/api/posts/credits/check')
        .set(bearer('not-a-real-token'))
        .expect(401);
    });
  });

  describe('credit check: the balance belongs to the caller', () => {
    it('reports 0 and an explicit zero-credit state for a brand-new account', async () => {
      const { body } = await api()
        .get('/api/posts/credits/check')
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
        .get('/api/posts/credits/check')
        .set(bearer(funded.token))
        .expect(200);

      // 3 granted, 1 spent publishing (the wallet fixture's publish row).
      expect(body.balance).toBe(2);
      expect(body.canPublish).toBe(true);
      expect(body.reason).toBeNull();
    });

    it('reports 0 for an account that has rows summing to zero', async () => {
      const { body } = await api()
        .get('/api/posts/credits/check')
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
        .get('/api/posts/credits/check')
        .set(bearer(funded.token))
        .expect(200)).body;

      const virginBody = (await api()
        .get('/api/posts/credits/check')
        .set(bearer(virgin.token))
        .expect(200)).body;

      expect(fundedBody.balance).toBe(2);
      expect(virginBody.balance).toBe(0);
      expect(virginBody).not.toHaveProperty('userId');
    });
  });

  describe('credit check: organisation balances stay separate', () => {
    it('answers for the organisation the admin runs, not the person', async () => {
      const { body } = await api()
        .get('/api/posts/credits/check')
        .set(bearer(orgA.token))
        .expect(200);

      expect(body.accountType).toBe('organization');
      // 5 was credited to the organisation row; the admin has no personal row.
      expect(body.balance).toBe(5);
      expect(body.canPublish).toBe(true);
    });

    it('keeps a second organisation at zero', async () => {
      const { body } = await api()
        .get('/api/posts/credits/check')
        .set(bearer(orgB.token))
        .expect(200);

      expect(body.accountType).toBe('organization');
      expect(body.balance).toBe(0);
      expect(body.canPublish).toBe(false);
    });
  });

  describe('credit check: 403 for an account side with no active membership', () => {
    it.each(['organization', 'institution'] as const)(
      'refuses a %s account that runs nothing',
      async (accountType) => {
        const orphan =
          accountType === 'organization' ? orphanOrg : orphanInstitution;

        const { body } = await api()
          .get('/api/posts/credits/check')
          .set(bearer(orphan.token))
          .expect(403);

        // The contract's exact refusal body (M2-5-PST-02 §5): the same
        // message every other 403 uses, so the answer reveals nothing about
        // what was missing - membership, approval, or anything else.
        expect(body).toEqual({
          statusCode: 403,
          message: FORBIDDEN_MESSAGE,
          error: 'Forbidden',
        });
      },
    );
  });

  describe('credit check: a client-supplied account is refused', () => {
    it('rejects an attempt to name another account id', async () => {
      await api()
        .get('/api/posts/credits/check')
        .query({ accountId: funded.userId })
        .set(bearer(virgin.token))
        .expect(400);
    });

    it('rejects an attempt to supply a balance', async () => {
      await api()
        .get('/api/posts/credits/check')
        .query({ balance: '999999' })
        .set(bearer(virgin.token))
        .expect(400);
    });

    it('rejects an attempt to supply an account type', async () => {
      await api()
        .get('/api/posts/credits/check')
        .query({ accountType: 'organization' })
        .set(bearer(virgin.token))
        .expect(400);
    });

    it('rejects any other unexpected query parameter', async () => {
      await api()
        .get('/api/posts/credits/check')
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

  describe('credit history: the wallet over HTTP', () => {
    it('refuses an anonymous caller (same 401 body as the check)', async () => {
      const { body } = await api()
        .get('/api/posts/credits/history')
        .expect(401);

      expect(body).toEqual({ message: SESSION_EXPIRED_MESSAGE });
    });

    it('refuses a forged token', async () => {
      await api()
        .get('/api/posts/credits/history')
        .set(bearer('not-a-real-token'))
        .expect(401);
    });

    it('returns balance 0 and no entries for a brand-new account', async () => {
      const { body } = await api()
        .get('/api/posts/credits/history')
        .set(bearer(virgin.token))
        .expect(200);

      expect(body).toEqual({
        accountType: 'individual',
        balance: 0,
        total: 0,
        entries: [],
      });
    });

    it('returns the ledger newest first with balance and totals', async () => {
      const { body } = await api()
        .get('/api/posts/credits/history')
        .set(bearer(funded.token))
        .expect(200);

      // dev_seed 3 (Oct 1) + publish -1 (Oct 2): the publish is the newest
      // entry and carries its post title. createdBy is not exposed.
      expect(body.balance).toBe(2); // 3 granted, 1 spent publishing
      expect(body.total).toBe(2);
      expect(body.entries).toHaveLength(2);
      expect(body.entries[0]).toEqual({
        id: expect.any(String),
        amount: -1,
        reason: 'publish',
        postId: expect.any(String),
        postTitle: 'My project',
        createdAt: new Date(Date.UTC(2026, 0, 2, 0, 0, 0)).toISOString(),
      });
      expect(body.entries[1]).toEqual({
        id: expect.any(String),
        amount: 3,
        reason: 'dev_seed',
        postId: null,
        postTitle: null,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, 0)).toISOString(),
      });
      for (const entry of body.entries) {
        expect(entry).not.toHaveProperty('createdBy');
        expect(entry).not.toHaveProperty('accountId');
      }
    });

    it('never returns another individual rows', async () => {
      const { body } = await api()
        .get('/api/posts/credits/history')
        .set(bearer(funded.token))
        .expect(200);

      // spent's dev_seed/refund rows belong to a different account.
      expect(body.entries.some((e: { reason: string }) => e.reason === 'refund')).toBe(false);
      expect(body.total).toBe(2);
    });

    it('shows the organisation ledger to an org admin, not their own rows', async () => {
      const { body } = await api()
        .get('/api/posts/credits/history')
        .set(bearer(orgA.token))
        .expect(200);

      expect(body.accountType).toBe('organization');
      expect(body.entries.some((e: { reason: string }) => e.reason === 'dev_seed')).toBe(true);
      // The admin's personal 9-credit grant is accountType 'individual' and
      // may not surface here.
      expect(
        body.entries.some((e: { amount: number }) => e.amount === 9),
      ).toBe(false);
    });

    it('pages with limit/offset and caps limit at 50', async () => {
      const first = (await api()
        .get('/api/posts/credits/history')
        .query({ limit: 5, offset: 0 })
        .set(bearer(pager.token))
        .expect(200)).body;
      expect(first.entries).toHaveLength(5);
      // Newest first: the latest created (04:54) is first, not the earliest.
      expect(first.entries[0].createdAt).toBe(
        new Date(Date.UTC(2026, 0, 1, 0, 0, 54)).toISOString(),
      );

      const next = (await api()
        .get('/api/posts/credits/history')
        .query({ limit: 5, offset: 5 })
        .set(bearer(pager.token))
        .expect(200)).body;
      expect(next.entries[0].createdAt).toBe(
        new Date(Date.UTC(2026, 0, 1, 0, 0, 49)).toISOString(),
      );

      // A limit beyond the cap comes back as the capped amount, never an error.
      const capped = (await api()
        .get('/api/posts/credits/history')
        .query({ limit: 500 })
        .set(bearer(pager.token))
        .expect(200)).body;
      expect(capped.entries).toHaveLength(50);
      expect(capped.total).toBe(55);

      // Zero degrades to one row rather than an empty page or a Prisma error.
      const zero = (await api()
        .get('/api/posts/credits/history')
        .query({ limit: 0 })
        .set(bearer(pager.token))
        .expect(200)).body;
      expect(zero.entries).toHaveLength(1);
    });

    it('refuses a non-numeric limit with 400', async () => {
      await api()
        .get('/api/posts/credits/history')
        .query({ limit: 'lots' })
        .set(bearer(pager.token))
        .expect(400);
    });
  });

  /**
   * M2-5-PST-09: everyone signed in reads every published post of everyone;
   * drafts of nobody; deleted ones of nobody. The visibility rule is one
   * function in the service (feed.service.ts), so product decisions on
   * privacy change it in exactly one place.
   */
  describe('feed: published posts of everyone, drafts of nobody (M2-5-PST-09)', () => {
    const base = async () =>
      (await api().get('/api/feed').query({ limit: 100 }).set(bearer(feedUserB.token)).expect(200)).body as {
        posts: {
          id: string;
          postType: string;
          accountType: string;
          title: string | null;
          excerpt: string | null;
          tags: string | string[] | null;
          publishedAt: string;
          author: {
            displayName: string;
            avatarUrl: string | null;
            /** Present for individuals with a public profile, absent for organisations. */
            profile?: {
              username: string;
              bio: string | null;
              location: string | null;
              skills: string[];
              portfolioUrl: string | null;
              socialLinks: Record<string, string>;
              roles: string[];
              institution: string | null;
              verified: boolean;
            } | null;
          };
          details: Record<string, string>;
          mine: boolean;
        }[];
        total: number;
      };

    it('counts the published posts in total and per domain, and 401s with no session', async () => {
      // These are counts over every published post in the database. In CI both
      // jest workers share one database (TEST_DATABASE_URL), so another suite
      // can publish between two requests. Compare the counts with the feed only
      // when the counts read the same before and after the feed calls, and try
      // again otherwise; a real mismatch still fails every attempt.
      type Counts = { total: number; domains: Record<string, number> };
      const counts = async () =>
        (await api().get('/api/feed/counts').set(bearer(feedUserB.token)).expect(200)).body as Counts;
      const feedTotal = async (query: Record<string, string | number>) =>
        (await api().get('/api/feed').query({ limit: 1, ...query }).set(bearer(feedUserB.token)).expect(200)).body
          .total as number;

      let r: Counts | undefined;
      let feed: { total: number; domains: Record<string, number> } | undefined;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const before = await counts();
        const total = await feedTotal({});
        const domains: Record<string, number> = {};
        for (const domain of Object.keys(before.domains)) domains[domain] = await feedTotal({ domain });
        const after = await counts();
        if (JSON.stringify(before) === JSON.stringify(after)) {
          r = before;
          feed = { total, domains };
          break;
        }
      }
      expect(r).toBeDefined(); // the database settled at least once in five tries
      expect(r!.total).toBe(feed!.total);
      expect(Object.keys(r!.domains).sort()).toEqual([
        'academic_research',
        'ecosystem_enablement',
        'talent_opportunities',
        'ventures_innovation',
      ]);
      const sum = Object.values(r!.domains).reduce((a, b) => a + b, 0);
      expect(sum).toBe(r!.total);
      // A domain's count matches what filtering the feed by it returns.
      for (const [domain, count] of Object.entries(r!.domains)) {
        expect(feed!.domains[domain]).toBe(count);
      }
      await api().get('/api/feed/counts').expect(401);
    });

    describe('engagement: like, reshare, comment', () => {
      const stats = async (token: string) => {
        const r = await api().get(`/api/feed/${feedPostIds[0]}`).set(bearer(token)).expect(200);
        return r.body.post.stats as {
          likes: number; comments: number; reshares: number; liked: boolean; reshared: boolean;
        };
      };

      it('likes once per person, however many times it is pressed, and unlikes', async () => {
        const id = feedPostIds[0];
        await api().post(`/api/feed/${id}/like`).set(bearer(feedUserB.token)).expect(200);
        const again = await api().post(`/api/feed/${id}/like`).set(bearer(feedUserB.token)).expect(200);
        expect(again.body.stats).toMatchObject({ likes: 1, liked: true });

        // The other reader sees the count but not "liked".
        expect(await stats(feedUserA.token)).toMatchObject({ likes: 1, liked: false });

        const gone = await api().delete(`/api/feed/${id}/like`).set(bearer(feedUserB.token)).expect(200);
        expect(gone.body.stats).toMatchObject({ likes: 0, liked: false });
      });

      it('reshares and un-reshares, counted for everyone', async () => {
        const id = feedPostIds[0];
        const on = await api().post(`/api/feed/${id}/reshare`).set(bearer(feedUserB.token)).expect(200);
        expect(on.body.stats).toMatchObject({ reshares: 1, reshared: true });
        const off = await api().delete(`/api/feed/${id}/reshare`).set(bearer(feedUserB.token)).expect(200);
        expect(off.body.stats).toMatchObject({ reshares: 0, reshared: false });
      });

      it('adds, lists and counts comments; only the writer may delete one', async () => {
        const id = feedPostIds[0];
        const made = await api()
          .post(`/api/feed/${id}/comments`)
          .set(bearer(feedUserB.token))
          .send({ body: '  Great work  ' })
          .expect(201);
        expect(made.body.comment).toMatchObject({ body: 'Great work', mine: true });

        const asA = await api().get(`/api/feed/${id}/comments`).set(bearer(feedUserA.token)).expect(200);
        expect(asA.body.comments).toHaveLength(1);
        expect(asA.body.comments[0].mine).toBe(false);
        expect((await stats(feedUserA.token)).comments).toBe(1);

        await api()
          .delete(`/api/feed/${id}/comments/${made.body.comment.id}`)
          .set(bearer(feedUserA.token))
          .expect(403);
        await api()
          .delete(`/api/feed/${id}/comments/${made.body.comment.id}`)
          .set(bearer(feedUserB.token))
          .expect(204);
        expect((await stats(feedUserA.token)).comments).toBe(0);
      });

      it('refuses an empty or over-long comment', async () => {
        const id = feedPostIds[0];
        await api().post(`/api/feed/${id}/comments`).set(bearer(feedUserB.token)).send({ body: '   ' }).expect(400);
        await api()
          .post(`/api/feed/${id}/comments`)
          .set(bearer(feedUserB.token))
          .send({ body: 'x'.repeat(1001) })
          .expect(400);
      });

      it("gives a person their own post, like and reshare totals for the profile card, and nobody else's", async () => {
        const id = feedPostIds[0];
        await api().post(`/api/feed/${id}/like`).set(bearer(feedUserB.token)).expect(200);
        await api().post(`/api/feed/${id}/reshare`).set(bearer(feedUserB.token)).expect(200);

        const mineA = await api().get('/api/me/post-stats').set(bearer(feedUserA.token)).expect(200);
        expect(mineA.body.posts).toBeGreaterThan(0);
        expect(mineA.body.likes).toBeGreaterThanOrEqual(1);
        expect(mineA.body.reshares).toBeGreaterThanOrEqual(1);

        // B wrote nothing, so B's own numbers are zero whatever A received.
        const mineB = await api().get('/api/me/post-stats').set(bearer(feedUserB.token)).expect(200);
        expect(mineB.body).toEqual({ posts: 0, likes: 0, reshares: 0, connections: 0 });

        await api().get('/api/me/post-stats').expect(401);
        await api().delete(`/api/feed/${id}/like`).set(bearer(feedUserB.token)).expect(200);
        await api().delete(`/api/feed/${id}/reshare`).set(bearer(feedUserB.token)).expect(200);
      });

      it('answers 404 for a post that is not published, and 401 with no session', async () => {
        const missing = '00000000-0000-4000-8000-000000000000';
        await api().post(`/api/feed/${missing}/like`).set(bearer(feedUserB.token)).expect(404);
        await api().get(`/api/feed/${missing}/comments`).set(bearer(feedUserB.token)).expect(404);
        await api().post(`/api/feed/${feedPostIds[0]}/like`).expect(401);
      });
    });

    it('401s an anonymous caller on every feed route', async () => {
      const list = await api().get('/api/feed').expect(401);
      expect(list.body).toEqual({ message: SESSION_EXPIRED_MESSAGE });
      await api().get(`/api/feed/${feedPostIds[0]}`).expect(401);
      await api()
        .get(`/api/feed/${attachPostId}/attachments/${attachAttachmentId}/file`)
        .expect(401);
      await api().get('/api/feed').set(bearer('forged')).expect(401);
    });

    it("shows user A's published posts to user B, with author name, avatar and tags", async () => {
      const body = await base();
      const hack = body.posts.find((p) => p.title === `Hack ${suffix}`);
      expect(hack).toBeDefined();
      expect(hack?.postType).toBe('hackathon');
      expect(hack?.accountType).toBe('individual');
      // The comma-joined string is handed through as saved; the web reads it
      // with tagsOf(), which already handles both saved shapes.
      expect(hack?.tags).toBe('ev,ct');
      // 400 chars come back as a 280-char excerpt plus the ellipsis.
      expect(hack?.excerpt).toBe('A'.repeat(280) + '…');
      // The author's own type-specific text comes through; tags, numbers,
      // objects and blank values do not, and an oversized value is cut to 300.
      expect(hack?.details).toEqual({
        mode: 'Hybrid',
        prize: '5,00,000',
        registerLink: 'https://hack.example/register',
        long: 'x'.repeat(300),
      });
      expect(hack?.author).toEqual({
        displayName: 'Posts feda',
        avatarUrl: `https://cdn.iihub.test/feed-a-${suffix}.png`,
        username: `feda${suffix}.p`,
        logoUrl: null,
        verified: false,
        // The individual's public profile rides along for the left drawer.
        profile: {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          username: `feda${suffix}.p`,
          bio: null,
          location: null,
          skills: [],
          portfolioUrl: null,
          socialLinks: {},
          roles: [],
          institution: null,
          verified: false,
          // The feed now embeds the public parts of the profile so the
          // side drawer can show a full academic picture with one request.
          education: [],
          experience: [],
          certifications: [],
        },
      });

      const paper = body.posts.find((p) => p.title === `Paper ${suffix}`);
      expect(paper?.tags).toEqual(['ai', 'ml']);
      expect(paper?.details).toEqual({});
      expect(paper?.excerpt).toBe('A short published body.');
    });

    it('never lists a draft or a deleted post, neither one of anyone and neither the owner\'s own draft', async () => {
      const drafts = (await api().get('/api/posts/drafts?limit=100').set(bearer(feedUserA.token)).expect(200))
        .body.drafts as { id: string }[];
      expect(await base()).toMatchObject({
        posts: expect.not.arrayContaining(drafts),
      });

      const body = await base();
      expect(body.posts.find((p) => p.title === `Draft ${suffix}`)).toBeUndefined();
      expect(body.posts.find((p) => p.title === `Deleted ${suffix}`)).toBeUndefined();
    });

    it('orders strictly newest published first', async () => {
      const times = (await base()).posts.map((p) => Date.parse(p.publishedAt));
      for (let i = 1; i < times.length; i++) {
        expect(times[i - 1]).toBeGreaterThanOrEqual(times[i]);
      }
      // A attaches the same instant nowhere: the mar-2 post is before mar-1.
      const ids = (await base()).posts.map((p) => p.title);
      expect(ids.indexOf(`Hack ${suffix}`)).toBeLessThan(ids.indexOf(`Paper ${suffix}`));
    });

    it('labels an organisation post with the organisation, not the admin', async () => {
      const post = (await base()).posts.find((p) => p.title === `Grant call ${suffix}`);
      expect(post).toBeDefined();
      expect(post?.accountType).toBe('organization');
      // The tick the web draws comes from this real `verified`, not from
      // "the author is an organisation" (see PostCard). An organisation has no
      // profile page, so no username.
      expect(post?.author).toEqual({
        displayName: `Org a ${suffix}`,
        avatarUrl: null,
        username: null,
        logoUrl: null,
        verified: true,
      });
    });

    it('carries no private data and no internal account ids', async () => {
      const body = (await base()) as unknown as Record<string, unknown>;
      const stringified = JSON.stringify(body);
      expect(stringified).not.toMatch(/"(email|phone|accountId|account_id|authorId|createdBy|created_by)"/);
      // Only the keys the contract names.
      const first = (body.posts as Record<string, unknown>[]).find(
        (p) => p.title === `Hack ${suffix}`,
      );
      expect(Object.keys(first as Record<string, unknown>).sort()).toEqual([
        'accountType',
        'applied',
        'attachmentCount',
        'attachments',
        'audience',
        'author',
        'coverId',
        'details',
        'excerpt',
        'gated', // the NDA gate's public state (objective #5), never the protected body/files
        'id',
        'images', // the post's pictures: signed display links, caption, alt text - no storage path
        'mine',
        'ndaState', // this reader's NDA state: none | pending | revoked | approved | owner
        'postType',
        'publishedAt',
        'stats',
        'tags',
        'title',
      ]);
      expect(Object.keys(first?.author as Record<string, unknown>).sort()).toEqual([
        'avatarUrl',
        'displayName',
        'logoUrl',
        'profile',
        'username',
        'verified',
      ]);
      // The embedded profile is the public half of the person's own profile:
      // no contact data, only what the profile card shows.
      expect(first?.author).toMatchObject({
        profile: {
          username: expect.any(String),
          bio: null,
          location: null,
          skills: [],
          portfolioUrl: null,
          socialLinks: {},
          roles: [],
          institution: null,
          verified: false,
        },
      });
    });

    it('embeds a public author profile, nulls it when the profile is private, and never for an organisation', async () => {
      const authorOf = async (title: string) => {
        const body = (await base()) as { posts: Record<string, unknown>[] };
        return body.posts.find((p) => p.title === title)?.author as Record<string, unknown>;
      };

      // Individual, visibility public (the default): the whole block.
      const individual = await authorOf(`Hack ${suffix}`);
      expect(individual.profile).not.toBeNull();

      // The same person flips their profile to private: the block goes null
      // for everyone else, while name and picture stay as they were.
      const user = await prisma.user.findUnique({ where: { id: feedUserA.userId } });
      expect(user).not.toBeNull();
      await prisma.user.update({ where: { id: feedUserA.userId }, data: { visibility: 'private' } });
      try {
        const hidden = await authorOf(`Hack ${suffix}`);
        expect(hidden.profile).toBeNull();
        expect(hidden.displayName).toBe('Posts feda');
      } finally {
        await prisma.user.update({ where: { id: feedUserA.userId }, data: { visibility: 'public' } });
      }

      // An organisation is not a person: no profile key at all.
      const org = await authorOf(`Grant call ${suffix}`);
      expect('profile' in org).toBe(false);
    });

    it('marks only the reader’s own posts with mine, in the list and in the single read', async () => {
      // base() is reader B, who wrote none of the fixtures.
      expect((await base()).posts.every((p) => p.mine === false)).toBe(true);

      const asA = (await api().get('/api/feed').query({ limit: 100 }).set(bearer(feedUserA.token)).expect(200))
        .body.posts as { title: string | null; mine: boolean }[];
      expect(asA.find((p) => p.title === `Hack ${suffix}`)?.mine).toBe(true);
      expect(asA.find((p) => p.title === `Paper ${suffix}`)?.mine).toBe(true);
      // The organisation's post is not A's own, whoever pressed publish for it.
      expect(asA.find((p) => p.title === `Grant call ${suffix}`)?.mine).toBe(false);

      // The single-post read answers the same flag.
      const hackId = (await base()).posts.find((p) => p.title === `Hack ${suffix}`)?.id ?? '';
      const asOwner = (await api().get(`/api/feed/${hackId}`).set(bearer(feedUserA.token)).expect(200)).body.post;
      expect(asOwner.mine).toBe(true);
      const asReader = (await api().get(`/api/feed/${hackId}`).set(bearer(feedUserB.token)).expect(200)).body.post;
      expect(asReader.mine).toBe(false);
    });

    it('filters by type and by domain, both honestly', async () => {
      const typePage = (await api().get('/api/feed?type=hackathon').set(bearer(feedUserB.token)).expect(200)).body;
      expect(typePage.posts.map((p: { postType: string }) => p.postType)).toEqual(
        typePage.posts.map(() => 'hackathon'),
      );
      expect(typePage.posts.find((p: { title: string }) => p.title === `Hack ${suffix}`)).toBeDefined();
      expect(typePage.posts.find((p: { title: string }) => p.title === `Paper ${suffix}`)).toBeUndefined();

      const domainPage = (await api().get('/api/feed?domain=academic_research').set(bearer(feedUserB.token)).expect(200))
        .body;
      const inDomain = new Set(['ug_stem_project', 'pg_project', 'thesis', 'research_paper']);
      expect(domainPage.posts.map((p: { postType: string }) => p.postType) as string[]).toEqual(
        domainPage.posts.filter((p: { postType: string }) => inDomain.has(p.postType)).map((p: { postType: string }) => p.postType),
      );
      expect(domainPage.posts.find((p: { title: string }) => p.title === `Paper ${suffix}`)).toBeDefined();
      expect(domainPage.posts.find((p: { title: string }) => p.title === `Hack ${suffix}`)).toBeUndefined();

      await api().get('/api/feed?domain=no_such_domain').set(bearer(feedUserB.token)).expect(400);
      await api().get('/api/feed?type=pizza').set(bearer(feedUserB.token)).expect(400);
      // Anything undeclared is refused: the session carries nothing extra.
      await api().get('/api/feed?authorId=nonsense').set(bearer(feedUserB.token)).expect(400);
    });

    it('pages with limit/offset and caps limit at 50', async () => {
      const baseList = (await base()).posts;
      expect(baseList.length).toBeLessThanOrEqual(50);

      const sliced = (await api().get('/api/feed?limit=2&offset=1').set(bearer(feedUserB.token)).expect(200)).body;
      expect(sliced.posts).toHaveLength(2);
      expect(sliced.posts[0]).toEqual(baseList[1]);
      expect(sliced.posts[1]).toEqual(baseList[2]);

      // A limit beyond the cap returns exactly what 50 returns, never more.
      const capped = (await api().get('/api/feed?limit=500').set(bearer(feedUserB.token)).expect(200)).body;
      expect(capped.posts.length).toBeLessThanOrEqual(50);
      const fifty = (await api().get('/api/feed?limit=50').set(bearer(feedUserB.token)).expect(200)).body;
      // Only this suite's posts: other test files publish into the same feed
      // between the two requests (parallel workers), which is not what this checks.
      const ours = (posts: { id: string; title?: string | null }[]) =>
        posts.filter((p) => String(p.title ?? '').includes(suffix)).map((p) => p.id);
      expect(ours(capped.posts)).toEqual(ours(fifty.posts));
      expect(ours(fifty.posts).length).toBeGreaterThan(0);
      const zero = (await api().get('/api/feed?limit=0').set(bearer(feedUserB.token)).expect(200)).body;
      expect(zero.posts).toHaveLength(1);
    });

    it('serves one published post to anyone signed in, 404 for drafts and deleted ones', async () => {
      const hackId = (await base()).posts.find((p) => p.title === `Hack ${suffix}`)?.id ?? '';

      const { body } = await api().get(`/api/feed/${hackId}`).set(bearer(feedUserB.token)).expect(200);
      expect(body.post).toMatchObject({
        id: hackId,
        postType: 'hackathon',
        tags: 'ev,ct',
        body: 'A'.repeat(400), // the full body, not the excerpt
      });
      expect(Array.isArray(body.post.attachments)).toBe(true);

      // A draft is never readable here - not even its owner's.
      const drafts = (await api().get('/api/posts/drafts?limit=100').set(bearer(feedUserA.token)).expect(200))
        .body.drafts as { id: string }[];
      await api().get(`/api/feed/${drafts[0].id}`).set(bearer(feedUserA.token)).expect(404);

      // nor a deleted published post.
      const deadId = (await noSuchDeleted())?.id;
      expect(deadId).toBeDefined();
      await api().get(`/api/feed/${deadId}`).set(bearer(feedUserB.token)).expect(404);

      // A malformed id is a 400, not a probe.
      await api().get('/api/feed/not-a-uuid').set(bearer(feedUserB.token)).expect(400);
    });

    it('never serves an attachment that has not scanned clean', async () => {
      const { body } = await api()
        .get(`/api/feed/${attachPostId}`)
        .set(bearer(feedUserB.token))
        .expect(200);
      expect(body.post.attachments).toEqual([
        expect.objectContaining({ id: attachAttachmentId, scanStatus: 'pending' }),
      ]);

      // pending -> 409, whoever asks (foreign viewer, then the owner too).
      await api()
        .get(`/api/feed/${attachPostId}/attachments/${attachAttachmentId}/file`)
        .set(bearer(feedUserB.token))
        .expect(409);
      await api()
        .get(`/api/feed/${attachPostId}/attachments/${attachAttachmentId}/file`)
        .set(bearer(fedatt.token))
        .expect(409);

      // An attachment id from another post is "not found", not a leak.
      const ownAttachment = (await api()
        .get('/api/posts/drafts?limit=1')
        .set(bearer(feedUserA.token))
        .expect(200));
      void ownAttachment;
      await api()
        .get(`/api/feed/${attachPostId}/attachments/${feedPostIds[0]}/file`)
        .set(bearer(feedUserB.token))
        .expect(404);
    });

    // ----- account=mine (the organisation's own feed, Phase 2) ---------------

    it("serves one account's own posts only, without a total", async () => {
      const { body } = await api()
        .get('/api/feed?account=mine')
        .set(bearer(feedUserA.token))
        .expect(200);

      // Exactly A's two published posts, newest first: not the draft, not the
      // deleted one, not the organisation's grant call, not anyone else's.
      expect(body.posts.map((p: { title: string }) => p.title)).toEqual([
        `Hack ${suffix}`,
        `Paper ${suffix}`,
      ]);
      expect(body.posts.every((p: { accountType: string }) => p.accountType === 'individual')).toBe(true);
      // No count(*): "more?" is answered by the one row beyond the page.
      expect(body).not.toHaveProperty('total');
      expect(body.nextCursor).toBeNull(); // two posts fit in one page
    });

    it("serves an organisation's own posts with the organisation's real identity", async () => {
      const { body } = await api()
        .get('/api/feed?account=mine')
        .set(bearer(orgA.token))
        .expect(200);

      expect(body.posts).toHaveLength(1);
      expect(body.posts[0]).toMatchObject({
        title: `Grant call ${suffix}`,
        accountType: 'organization',
      });
      expect(body.posts[0].author).toEqual({
        displayName: `Org a ${suffix}`,
        avatarUrl: null,
        username: null,
        logoUrl: null,
        verified: true,
      });
      expect(body).not.toHaveProperty('total');
    });

    it('refuses scopes and cursors this endpoint did not hand out', async () => {
      // Only `mine` is a scope; a typo is a 400, never a silently global page.
      await api().get('/api/feed?account=everyone').set(bearer(feedUserA.token)).expect(400);

      // A cursor only belongs to account=mine: outside that scope it would be
      // silently ignored, which is worse than refusing it.
      const real = (
        await api().get('/api/feed?account=mine&limit=1').set(bearer(feedUserA.token)).expect(200)
      ).body.nextCursor as string | null;
      // (no next page here - build a cursor by hand for the scope check)
      const cursor = real ?? Buffer.from(`${Date.now()}|${feedPostIds[0]}`).toString('base64url');
      await api().get(`/api/feed?cursor=${encodeURIComponent(cursor)}`).set(bearer(feedUserA.token)).expect(400);

      // A cursor this endpoint never issued is a 400, not a first page.
      await api()
        .get(`/api/feed?account=mine&cursor=${encodeURIComponent('@@not a cursor@@')}`)
        .set(bearer(feedUserA.token))
        .expect(400);

      // And the whole scope needs a session, like every feed route.
      await api().get('/api/feed?account=mine').expect(401);
    });

    it('walks the whole account feed by cursor: no gaps, no repeats', async () => {
      // Three more published posts, newer than everything (this test runs last,
      // so nothing earlier sees them). Hours ascend with creation, so the last
      // one created is also the newest published - the walk is by
      // published_at DESC, and the pages below read newest first.
      for (const [i, hours] of [4, 5, 6].entries()) {
        await feedPost({
          authorId: feedUserA.userId,
          accountType: 'individual',
          accountId: feedUserA.userId,
          postType: 'hackathon',
          status: 'published',
          title: `Paged ${i} ${suffix}`,
          body: 'Keyset page fixture.',
          publishedAt: new Date(Date.now() + hours * 3600_000),
        });
      }

      const page = async (cursor?: string) => {
        const qs = `/api/feed?account=mine&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
        return (await api().get(qs).set(bearer(feedUserA.token)).expect(200)).body as {
          posts: { id: string; title: string }[];
          nextCursor: string | null;
        };
      };

      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const p = await page(cursor ?? undefined);
        seen.push(...p.posts.map((x) => x.id));
        cursor = p.nextCursor;
        pages += 1;
        expect(pages).toBeLessThan(10); // a broken cursor must not loop forever
      } while (cursor);

      expect(pages).toBe(3); // 5 posts at 2 per page: 2 + 2 + 1
      expect(seen).toHaveLength(new Set(seen).size); // no post on two pages
      expect(new Set(seen).size).toBe(5);

      // And the pages themselves, newest first across the whole walk.
      const firstPage = await page();
      expect(firstPage.posts.map((p2) => p2.title)).toEqual([
        `Paged 2 ${suffix}`,
        `Paged 1 ${suffix}`,
      ]);
      const secondPage = await page(firstPage.nextCursor as string);
      expect(secondPage.posts.map((p2) => p2.title)).toEqual([
        `Paged 0 ${suffix}`,
        `Hack ${suffix}`,
      ]);
      const thirdPage = await page(secondPage.nextCursor as string);
      expect(thirdPage.posts.map((p2) => p2.title)).toEqual([`Paper ${suffix}`]);
      expect(thirdPage.nextCursor).toBeNull();
    });

    it('carries the organisation logo into the feed once it is set', async () => {
      const logoUrl = `https://cdn.iihub.test/org-a-logo-${suffix}.png`;
      // orgIds[0] is `Org a ${suffix}` (created first in orgRow).
      await prisma.organization.update({ where: { id: orgIds[0] }, data: { logoUrl } });

      const { body } = await api()
        .get('/api/feed?account=mine')
        .set(bearer(orgA.token))
        .expect(200);
      expect(body.posts[0].author.logoUrl).toBe(logoUrl);
      expect(body.posts[0].author.verified).toBe(true);
    });

    /** The deleted post's id, for the detail 404. */
    const noSuchDeleted = async () =>
      prisma.post.findFirst({ where: { deletedAt: { not: null }, id: { in: feedPostIds } }, select: { id: true } });
  });

  /**
   * Phase 3: an organisation/institution session posts as its own account,
   * through the same routes individuals use - the server resolves the
   * account from the session, so there is no org-only endpoint. This publish
   * is quarantined like `fedatt`'s: the -1 ledger row it writes points at the
   * post, so the post can never be hard-deleted and is deliberately not in
   * feedPostIds. Its publishedAt (now) sorts below the future-stamped feed
   * fixtures, and its title carries this run's suffix like every other post
   * the suite creates.
   */
  describe('organisation posting over HTTP (Phase 3)', () => {
    /** The post this run creates, publishes and quarantines. */
    let orgPostId: string;

    it('creates a draft as the organisation, not as the admin', async () => {
      const membership = await prisma.orgMember.findFirst({
        where: { userId: orgA.userId, status: 'active' },
        select: { orgId: true },
      });
      expect(membership).not.toBeNull();

      const { body } = await api()
        .post('/api/posts/drafts')
        .set(bearer(orgA.token))
        .send({
          postType: 'hackathon',
          title: `Org release ${suffix}`,
          body: 'A long enough description.',
        })
        .expect(201);

      expect(body.post.accountType).toBe('organization');
      expect(body.post.status).toBe('draft');
      orgPostId = body.post.id as string;

      // The response view carries no account ids (the contract keeps them
      // server-side), so the "not as the admin" proof is the stored row: the
      // draft sits on the organisation's account, never the admin's own.
      const stored = await prisma.post.findUnique({
        where: { id: orgPostId },
        select: { accountId: true, authorId: true },
      });
      expect(stored?.accountId).toBe(membership?.orgId);
      expect(stored?.authorId).toBe(orgA.userId);
    });

    it('lists the draft to the organisation, typed to its own account', async () => {
      const { body } = await api()
        .get('/api/posts/drafts')
        .query({ limit: 20, offset: 0 })
        .set(bearer(orgA.token))
        .expect(200);

      const draft = (body.drafts as { id: string; accountType: string }[]).find((d) => d.id === orgPostId);
      expect(draft).toBeDefined();
      expect(draft?.accountType).toBe('organization');
    });

    it('answers 404 - never 403 - to another organisation’s admin', async () => {
      await api()
        .patch(`/api/posts/${orgPostId}`)
        .set(bearer(orgB.token))
        .send({ expectedVersion: 1, title: 'Stolen' })
        .expect(404);
    });

    it('edits with the issued version, and refuses a stale write with 409', async () => {
      const patched = await api()
        .patch(`/api/posts/${orgPostId}`)
        .set(bearer(orgA.token))
        .send({ expectedVersion: 1, title: `Org release ${suffix} - edited` })
        .expect(200);
      expect(patched.body.post.version).toBe(2);

      await api()
        .patch(`/api/posts/${orgPostId}`)
        .set(bearer(orgA.token))
        .send({ expectedVersion: 1, title: 'A stale write must not win' })
        .expect(409);
    });

    it('publishes, charges the organisation, and drops its balance by one', async () => {
      const published = await api()
        .post(`/api/posts/${orgPostId}/publish`)
        .set(bearer(orgA.token))
        .expect(200);
      expect(published.body.charged).toBe(true);
      expect(published.body.post.accountType).toBe('organization');
      expect(published.body.post.status).toBe('published');

      const check = await api()
        .get('/api/posts/credits/check')
        .set(bearer(orgA.token))
        .expect(200);
      // 5 dev_seed credited in beforeAll; the publish spent one.
      expect(check.body.balance).toBe(4);
    });

    it('spends nothing from the organisation that did not publish', async () => {
      const check = await api()
        .get('/api/posts/credits/check')
        .set(bearer(orgB.token))
        .expect(200);
      expect(check.body.balance).toBe(0);
    });
  });
});
