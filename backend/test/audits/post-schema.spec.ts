/// <reference types="jest" />

// Loaded first so the DATABASE_URL check below sees real values locally.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { Test, TestingModule } from '@nestjs/testing';

import { PrismaModule } from '../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../libs/database/postgres/prisma.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' ||
  process.env.GITHUB_ACTIONS === 'true' ||
  process.env.VERCEL === '1';

// "Fail in CI, skip local" - same rule as org-schema.spec: skipping these in
// CI would falsely mark the post and credit rules as proven.
if (!databaseUrl && isCi) {
  throw new Error(
    'post schema tests require DATABASE_URL. They prove the credit ledger ' +
      'rules (M2-5-PST-01); skipping them in CI would falsely mark the task ' +
      'as finished.',
  );
}

if (!databaseUrl) {
  // eslint-disable-next-line no-console
  console.warn(
    '[post-schema.spec] DATABASE_URL not set - DB-backed tests are SKIPPED ' +
      'locally. They still run and must pass in CI.',
  );
}

const describeDb = databaseUrl ? describe : describe.skip;

const POST_TYPES = [
  'ug_stem_project',
  'pg_project',
  'thesis',
  'research_paper',
  'startup_idea',
  'startup_venture',
  'problem_statement',
  'event',
  'internship_opening',
  'job_opening',
  'freelance_gig',
  'mentor_opportunity',
  'hackathon',
  'challenge_competition',
  'funding_opportunity',
  'lab_resource',
] as const;

/**
 * Post tables and credit ledger (M2-5-PST-01, TC_POST_001 and TC_POST_002).
 * They run against the real constraints and triggers in the test database: a
 * mock would prove nothing about a partial unique index or a trigger.
 *
 * Clean-up note: the ledger rejects UPDATE and DELETE on purpose, and a post
 * that has a ledger row cannot be deleted. So these tests give every account a
 * random id (they never share a balance with anything else) and remove only
 * what the database allows. Published posts and their ledger rows stay in the
 * test database; they are harmless and are wiped with the test database.
 */
describeDb('post and credit ledger schema (M2-5-PST-01)', () => {
  let module: TestingModule;
  let prisma: PrismaService;

  const token = () => randomUUID().slice(0, 8);
  let authorId: string;
  const draftPostIds: string[] = [];

  const draft = async (
    accountType: string,
    accountId: string,
    postType: string = 'hackathon',
    extra: Record<string, unknown> = {},
  ) => {
    const post = await prisma.post.create({
      data: { accountType, accountId, authorId, postType, ...extra },
    });
    draftPostIds.push(post.id);
    return post;
  };

  const published = (accountType: string, accountId: string) =>
    draft(accountType, accountId, 'internship_opening', {
      status: 'published',
      title: 'Summer internship',
      publishedAt: new Date(),
    });

  const ledger = (data: {
    accountType: string;
    accountId: string;
    amount: number;
    reason: string;
    postId?: string;
  }) => prisma.creditLedger.create({ data });

  const balance = async (accountType: string, accountId: string) => {
    const rows = await prisma.$queryRaw<{ balance: number }[]>`
      SELECT balance FROM credit_balances
      WHERE account_type = ${accountType} AND account_id = ${accountId}::uuid`;
    return rows.length === 0 ? 0 : rows[0].balance;
  };

  const ledgerCount = (accountType: string, accountId: string) =>
    prisma.creditLedger.count({ where: { accountType, accountId } });

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
    }).compile();
    prisma = module.get(PrismaService);

    const tag = token();
    const user = await prisma.user.create({
      data: {
        fullName: 'Post Schema Author',
        firstName: 'Post Schema',
        lastName: 'Author',
        username: `ps${tag}${token()}`.replace(/[^a-z0-9._]/g, ''),
        email: `post-schema-${tag}@iihub.test`,
        consentAt: new Date(),
        accountState: 'active',
      },
    });
    authorId = user.id;
  }, 60000);

  afterAll(async () => {
    if (prisma) {
      // Only drafts with no ledger row can go; see the note above.
      await prisma.post.deleteMany({
        where: { id: { in: draftPostIds }, status: 'draft' },
      });
    }
    await module.close();
  });

  describe('posts', () => {
    it('stores all 16 post types in the same table, with no per-type columns', async () => {
      const account = randomUUID();
      for (const postType of POST_TYPES) {
        const post = await draft('individual', account, postType, {
          details: { anything: `for ${postType}` },
        });
        expect(post.postType).toBe(postType);
      }
      expect(POST_TYPES).toHaveLength(16);
    });

    it('bumps the version on every update so a stale write can be detected', async () => {
      const post = await draft('individual', randomUUID());
      expect(post.version).toBe(1);
      const first = await prisma.post.update({
        where: { id: post.id },
        data: { title: 'First edit' },
      });
      expect(first.version).toBe(2);
      const stale = await prisma.post.updateMany({
        where: { id: post.id, version: 1 },
        data: { title: 'Lost update' },
      });
      expect(stale.count).toBe(0);
    });

    it('rejects a post type that is not one of the 16', async () => {
      await expect(
        draft('individual', randomUUID(), 'not_a_real_type'),
      ).rejects.toThrow();
    });

    it('rejects an unknown account type and an unknown status', async () => {
      await expect(draft('admin', randomUUID())).rejects.toThrow();
      await expect(
        draft('individual', randomUUID(), 'hackathon', { status: 'archived' }),
      ).rejects.toThrow();
    });

    it('lets a draft be half empty but not a published post', async () => {
      const account = randomUUID();
      const half = await draft('individual', account);
      expect(half.status).toBe('draft');
      expect(half.title).toBeNull();

      await expect(
        draft('individual', account, 'hackathon', {
          status: 'published',
          publishedAt: new Date(),
        }),
      ).rejects.toThrow();
      await expect(
        draft('individual', account, 'hackathon', {
          status: 'published',
          title: 'No date',
        }),
      ).rejects.toThrow();
      await expect(
        draft('individual', account, 'hackathon', { publishedAt: new Date() }),
      ).rejects.toThrow();
    });

    it('keeps attachments as references and rejects a duplicate or an empty file', async () => {
      const post = await draft('individual', randomUUID());
      const base = {
        postId: post.id,
        storageRef: `media/${token()}`,
        fileName: 'report.pdf',
        contentType: 'application/pdf',
        uploadedBy: authorId,
      };
      await prisma.postAttachment.create({
        data: { ...base, sizeBytes: 1024 },
      });
      await expect(
        prisma.postAttachment.create({ data: { ...base, sizeBytes: 2048 } }),
      ).rejects.toThrow();
      await expect(
        prisma.postAttachment.create({
          data: { ...base, storageRef: `media/${token()}`, sizeBytes: 0 },
        }),
      ).rejects.toThrow();
    });
  });

  describe('credit ledger', () => {
    it('keeps an Individual and an Organization balance apart', async () => {
      const person = randomUUID();
      const org = randomUUID();
      await ledger({
        accountType: 'individual',
        accountId: person,
        amount: 5,
        reason: 'dev_seed',
      });
      await ledger({
        accountType: 'organization',
        accountId: org,
        amount: 2,
        reason: 'top_up',
      });

      expect(await balance('individual', person)).toBe(5);
      expect(await balance('organization', org)).toBe(2);
      // Same id under the other account type is a different account.
      expect(await balance('organization', person)).toBe(0);
      expect(await balance('individual', org)).toBe(0);
    });

    it('does not debit anything when a draft is created, updated or deleted', async () => {
      const account = randomUUID();
      await ledger({
        accountType: 'individual',
        accountId: account,
        amount: 3,
        reason: 'dev_seed',
      });
      const rowsBefore = await ledgerCount('individual', account);

      const post = await draft('individual', account);
      await prisma.post.update({
        where: { id: post.id },
        data: {
          title: 'Edited',
          body: 'More text',
          details: { stipend: 5000 },
        },
      });
      await prisma.post.delete({ where: { id: post.id } });

      expect(await ledgerCount('individual', account)).toBe(rowsBefore);
      expect(await balance('individual', account)).toBe(3);
    });

    it('charges exactly one credit for a published post, and traces it to the post', async () => {
      const account = randomUUID();
      await ledger({
        accountType: 'individual',
        accountId: account,
        amount: 2,
        reason: 'dev_seed',
      });
      const post = await published('individual', account);

      const debit = await ledger({
        accountType: 'individual',
        accountId: account,
        amount: -1,
        reason: 'publish',
        postId: post.id,
      });

      expect(debit.postId).toBe(post.id);
      expect(debit.accountId).toBe(account);
      expect(await balance('individual', account)).toBe(1);
    });

    it('refuses a second publish debit for the same post', async () => {
      const account = randomUUID();
      const post = await published('individual', account);
      const debit = {
        accountType: 'individual',
        accountId: account,
        amount: -1,
        reason: 'publish',
        postId: post.id,
      };
      await ledger(debit);
      await expect(ledger(debit)).rejects.toThrow();
      expect(await ledgerCount('individual', account)).toBe(1);
    });

    it('refuses a publish debit for a draft', async () => {
      const account = randomUUID();
      const post = await draft('individual', account);
      await expect(
        ledger({
          accountType: 'individual',
          accountId: account,
          amount: -1,
          reason: 'publish',
          postId: post.id,
        }),
      ).rejects.toThrow(/draft post cannot be charged/);
    });

    it('refuses a publish debit on an account that does not own the post', async () => {
      const owner = randomUUID();
      const stranger = randomUUID();
      const post = await published('individual', owner);

      await expect(
        ledger({
          accountType: 'individual',
          accountId: stranger,
          amount: -1,
          reason: 'publish',
          postId: post.id,
        }),
      ).rejects.toThrow(/post's own account/);
      await expect(
        ledger({
          accountType: 'organization',
          accountId: owner,
          amount: -1,
          reason: 'publish',
          postId: post.id,
        }),
      ).rejects.toThrow(/post's own account/);
    });

    it('refuses a publish row that is not exactly one credit or has no post', async () => {
      const account = randomUUID();
      const post = await published('individual', account);
      await expect(
        ledger({
          accountType: 'individual',
          accountId: account,
          amount: -2,
          reason: 'publish',
          postId: post.id,
        }),
      ).rejects.toThrow();
      await expect(
        ledger({
          accountType: 'individual',
          accountId: account,
          amount: 1,
          reason: 'publish',
          postId: post.id,
        }),
      ).rejects.toThrow();
      await expect(
        ledger({
          accountType: 'individual',
          accountId: account,
          amount: -1,
          reason: 'publish',
        }),
      ).rejects.toThrow();
    });

    it('refuses a zero row, a negative top-up and an unknown reason', async () => {
      const account = randomUUID();
      await expect(
        ledger({
          accountType: 'individual',
          accountId: account,
          amount: 0,
          reason: 'adjustment',
        }),
      ).rejects.toThrow();
      await expect(
        ledger({
          accountType: 'individual',
          accountId: account,
          amount: -5,
          reason: 'top_up',
        }),
      ).rejects.toThrow();
      await expect(
        ledger({
          accountType: 'individual',
          accountId: account,
          amount: 1,
          reason: 'gift',
        }),
      ).rejects.toThrow();
    });

    it('is append-only: a row can be neither changed nor deleted', async () => {
      const account = randomUUID();
      const row = await ledger({
        accountType: 'individual',
        accountId: account,
        amount: 4,
        reason: 'dev_seed',
      });

      await expect(
        prisma.creditLedger.update({
          where: { id: row.id },
          data: { amount: 400 },
        }),
      ).rejects.toThrow(/append-only/);
      await expect(
        prisma.creditLedger.delete({ where: { id: row.id } }),
      ).rejects.toThrow(/append-only/);
      expect(await balance('individual', account)).toBe(4);
    });

    it('does not let a post with a ledger row be deleted', async () => {
      const account = randomUUID();
      const post = await published('individual', account);
      await ledger({
        accountType: 'individual',
        accountId: account,
        amount: -1,
        reason: 'publish',
        postId: post.id,
      });
      await expect(
        prisma.post.delete({ where: { id: post.id } }),
      ).rejects.toThrow();
    });
  });
});
