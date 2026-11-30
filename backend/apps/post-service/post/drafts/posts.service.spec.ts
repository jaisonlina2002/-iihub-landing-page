/// <reference types="jest" />

// Loaded first so the DATABASE_URL check below sees real values locally.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { jest } from '@jest/globals';

import { RbacService } from '../../../identity-service/auth/rbac/rbac.service';
import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import type { NotificationsService } from '../../../notification-service/notifications/notifications.service';
import { PostAccessService } from '../attachments/post-access.service';
import { InsufficientCreditsException, PostsService } from './posts.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' ||
  process.env.GITHUB_ACTIONS === 'true' ||
  process.env.VERCEL === '1';

// "Fail in CI, skip local", like post-schema.spec: skipping these in CI would
// falsely mark the draft and publish rules as proven.
if (!databaseUrl && isCi) {
  throw new Error(
    'post draft/publish tests require DATABASE_URL (M2-5-PST-05); skipping ' +
      'them in CI would falsely mark the task as finished.',
  );
}
if (!databaseUrl) {
  // eslint-disable-next-line no-console
  console.warn('[posts.service.spec] DATABASE_URL not set - DB-backed tests are SKIPPED locally.');
}
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * Drafts and atomic publish (M2-5-PST-05, TC_POST_008 to TC_POST_010). They
 * run on the real constraints and triggers: the credit rules live partly in
 * the database, and a mock would prove nothing about them. Every test uses a
 * fresh user, so no test shares a balance with another. Published posts and
 * their ledger rows stay (the ledger is append-only) and go with the test DB.
 */
describeDb('PostsService drafts and publish (M2-5-PST-05)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let posts: PostsService;
  const draftIds: string[] = [];

  const newUser = async () => {
    const tag = randomUUID().slice(0, 8);
    const user = await prisma.user.create({
      data: {
        fullName: 'Draft Tester',
        firstName: 'Draft',
        lastName: 'Tester',
        username: `dt${tag}`,
        email: `draft-${tag}@iihub.test`,
        consentAt: new Date(),
        accountState: 'active',
      },
    });
    return user.id;
  };

  const withCredits = async (userId: string, amount: number) => {
    if (amount > 0) {
      await prisma.creditLedger.create({
        data: { accountType: 'individual', accountId: userId, amount, reason: 'dev_seed' },
      });
    }
  };

  const balance = async (userId: string) => {
    const rows = await prisma.$queryRaw<{ balance: number }[]>`
      SELECT balance FROM credit_balances
      WHERE account_type = 'individual' AND account_id = ${userId}::uuid`;
    return rows.length === 0 ? 0 : rows[0].balance;
  };

  const debits = (userId: string) =>
    prisma.creditLedger.count({
      where: { accountType: 'individual', accountId: userId, reason: 'publish' },
    });

  const ready = async (userId: string) => {
    const { id } = await posts.createDraft(userId, {
      postType: 'hackathon',
      title: 'Smart Mobility Challenge',
      body: 'A description that is long enough.',
    });
    draftIds.push(id);
    return id;
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [PostsService, PostAccessService, RbacService],
    }).compile();
    prisma = module.get(PrismaService);
    posts = module.get(PostsService);
  }, 60000);

  afterAll(async () => {
    if (prisma) {
      // Only drafts without a ledger row can go; see the note above.
      await prisma.post.deleteMany({ where: { id: { in: draftIds }, status: 'draft' } });
      await module.close();
    }
  });

  describe('drafts', () => {
    it('saves an incomplete draft on the session account and never debits', async () => {
      const user = await newUser();
      await withCredits(user, 3);

      const { id, status, version, accountType } = await posts.createDraft(user, {
        postType: 'thesis',
      });
      draftIds.push(id);

      expect({ status, version, accountType }).toEqual({
        status: 'draft',
        version: 1,
        accountType: 'individual',
      });
      const row = await prisma.post.findUniqueOrThrow({ where: { id } });
      expect(row.accountId).toBe(user);
      expect(row.authorId).toBe(user);
      expect(await balance(user)).toBe(3);
      expect(await debits(user)).toBe(0);
    });

    it('requires live person accounts and stores their account-backed identity', async () => {
      const author = await newUser();
      const mentorId = await newUser();
      const mentor = await prisma.user.findUniqueOrThrow({ where: { id: mentorId } });
      const { id } = await posts.createDraft(author, {
        postType: 'ug_stem_project',
        details: {
          mentor: JSON.stringify([{ userId: mentorId, name: 'Spoofed Name', username: 'spoofed' }]),
        },
      });
      draftIds.push(id);
      const saved = await prisma.post.findUniqueOrThrow({ where: { id } });
      expect(JSON.parse((saved.details as Record<string, string>).mentor)).toEqual([
        { userId: mentorId, name: mentor.fullName, username: mentor.username },
      ]);

      await expect(posts.createDraft(author, {
        postType: 'ug_stem_project',
        details: {
          mentor: JSON.stringify([{ userId: randomUUID(), name: 'Not an account' }]),
        },
      })).rejects.toThrow('A person account was not found.');
    });

    it('edits and resumes a draft without touching credits', async () => {
      const user = await newUser();
      await withCredits(user, 2);
      const id = await ready(user);

      const edited = await posts.updateDraft(user, id, {
        expectedVersion: 1,
        title: 'New title',
        details: { stage: 'idea' },
      });
      expect(edited).toMatchObject({ title: 'New title', details: { stage: 'idea' }, version: 2 });

      const resumed = await posts.getPost(user, id);
      expect(resumed).toMatchObject({ title: 'New title', version: 2, status: 'draft' });
      expect(await balance(user)).toBe(2);
      expect(await debits(user)).toBe(0);
    });

    it('refuses a stale edit instead of overwriting newer work', async () => {
      const user = await newUser();
      const id = await ready(user);
      await posts.updateDraft(user, id, { expectedVersion: 1, title: 'Tab one' });

      await expect(
        posts.updateDraft(user, id, { expectedVersion: 1, title: 'Tab two' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect((await posts.getPost(user, id)).title).toBe('Tab one');
    });

    it('throws a draft away: it leaves the list, and cannot be opened or published', async () => {
      const user = await newUser();
      await withCredits(user, 2);
      const keep = await ready(user);
      const drop = await ready(user);

      await posts.deletePost(user, drop);

      const { drafts, total } = await posts.listDrafts(user);
      expect(total).toBe(1);
      expect(drafts.map((d) => d.id)).toEqual([keep]);
      await expect(posts.getPost(user, drop)).rejects.toBeInstanceOf(NotFoundException);
      await expect(posts.publish(user, drop)).rejects.toBeInstanceOf(NotFoundException);
      expect(await debits(user)).toBe(0);
    });

    it("will not delete another account's post, but deletes one's own published post", async () => {
      const owner = await newUser();
      const stranger = await newUser();
      await withCredits(owner, 1);
      const id = await ready(owner);

      await expect(posts.deletePost(stranger, id)).rejects.toBeInstanceOf(ForbiddenException);
      expect((await posts.getPost(owner, id)).status).toBe('draft');

      await posts.publish(owner, id);
      // A published post is soft-deleted too: the row stays for audit, the post
      // leaves every list.
      await posts.deletePost(owner, id);
      await expect(posts.getPost(owner, id)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lists only the account own drafts', async () => {
      const mine = await newUser();
      const theirs = await newUser();
      const a = await ready(mine);
      await ready(theirs);

      const { drafts, total } = await posts.listDrafts(mine);
      expect(total).toBe(1);
      expect(drafts.map((d) => d.id)).toEqual([a]);
    });

    it("hides another account's draft: read, edit and publish all look like not found", async () => {
      const owner = await newUser();
      const stranger = await newUser();
      await withCredits(stranger, 5);
      const id = await ready(owner);

      await expect(posts.getPost(stranger, id)).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        posts.updateDraft(stranger, id, { expectedVersion: 1, title: 'Mine now' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(posts.publish(stranger, id)).rejects.toBeInstanceOf(NotFoundException);
      expect(await debits(stranger)).toBe(0);
      expect(await debits(owner)).toBe(0);
    });

    it('does not let a deleted user create a post', async () => {
      const user = await newUser();
      await prisma.user.update({ where: { id: user }, data: { deletedAt: new Date() } });
      await expect(posts.createDraft(user, { postType: 'thesis' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });

  describe('publish', () => {
    it('publishes and spends exactly one credit, with one ledger row for the post', async () => {
      const user = await newUser();
      await withCredits(user, 3);
      const id = await ready(user);

      const result = await posts.publish(user, id);

      expect(result.charged).toBe(true);
      expect(result.post).toMatchObject({ id, status: 'published' });
      expect(result.post.publishedAt).toBeInstanceOf(Date);
      expect(await balance(user)).toBe(2);
      const rows = await prisma.creditLedger.findMany({ where: { postId: id } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        accountType: 'individual',
        accountId: user,
        amount: -1,
        reason: 'publish',
        createdBy: user,
      });
    });

    it('queues exactly one alert-matching job for the post, in the same transaction as the publish', async () => {
      const user = await newUser();
      await withCredits(user, 3);
      const id = await ready(user);
      expect(await prisma.alertMatchJob.count({ where: { postId: id } })).toBe(0); // a draft is not matched

      await posts.publish(user, id);
      await posts.publish(user, id);

      expect(await prisma.alertMatchJob.findMany({ where: { postId: id } })).toEqual([expect.objectContaining({ status: 'pending' })]);
    });

    it('a repeated publish returns the same post and charges nothing more', async () => {
      const user = await newUser();
      await withCredits(user, 3);
      const id = await ready(user);

      const first = await posts.publish(user, id);
      const second = await posts.publish(user, id);

      expect(first.charged).toBe(true);
      expect(second.charged).toBe(false);
      expect(second.post.id).toBe(id);
      expect(await debits(user)).toBe(1);
      expect(await balance(user)).toBe(2);
    });

    it('simultaneous publishes of one post charge once', async () => {
      const user = await newUser();
      await withCredits(user, 5);
      const id = await ready(user);

      const results = await Promise.all(Array.from({ length: 5 }, () => posts.publish(user, id)));

      expect(results.filter((r) => r.charged)).toHaveLength(1);
      expect(await debits(user)).toBe(1);
      expect(await balance(user)).toBe(4);
    });

    it('simultaneous publishes of different posts cannot spend the last credit twice', async () => {
      const user = await newUser();
      await withCredits(user, 1);
      const a = await ready(user);
      const b = await ready(user);

      const outcomes = await Promise.allSettled([posts.publish(user, a), posts.publish(user, b)]);

      expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
      const failed = outcomes.find((o) => o.status === 'rejected') as PromiseRejectedResult;
      expect(failed.reason).toBeInstanceOf(InsufficientCreditsException);
      expect(await balance(user)).toBe(0);
      expect(await debits(user)).toBe(1);
    });

    it('with no credits it answers 402 with the balance and leaves the draft a draft', async () => {
      const user = await newUser();
      const id = await ready(user);

      const attempt = posts.publish(user, id);
      await expect(attempt).rejects.toBeInstanceOf(InsufficientCreditsException);
      await expect(attempt).rejects.toMatchObject({
        status: 402,
        response: { code: 'insufficient_credits', balance: 0 },
      });
      expect((await posts.getPost(user, id)).status).toBe('draft');
      expect(await debits(user)).toBe(0);
    });

    it('an incomplete post is refused, names what is missing, and costs nothing', async () => {
      const user = await newUser();
      await withCredits(user, 2);
      const { id } = await posts.createDraft(user, { postType: 'thesis', title: 'Only a title' });
      draftIds.push(id);

      const attempt = posts.publish(user, id);
      await expect(attempt).rejects.toBeInstanceOf(UnprocessableEntityException);
      await expect(attempt).rejects.toMatchObject({ response: { missing: ['body'] } });
      expect((await posts.getPost(user, id)).status).toBe('draft');
      expect(await balance(user)).toBe(2);
      expect(await debits(user)).toBe(0);
    });

    it('a failure after the post update rolls the status change back too', async () => {
      const user = await newUser();
      await withCredits(user, 2);
      const id = await ready(user);

      // Make the ledger insert fail inside the transaction, after the post
      // has already been marked published, with a trigger on this post only.
      await prisma.$executeRawUnsafe(
        `CREATE OR REPLACE FUNCTION pst05_fail() RETURNS trigger AS $$
         BEGIN RAISE EXCEPTION 'forced ledger failure'; END; $$ LANGUAGE plpgsql`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE TRIGGER pst05_fail_${id.replace(/-/g, '')} BEFORE INSERT ON credit_ledger
         FOR EACH ROW WHEN (NEW.post_id = '${id}'::uuid) EXECUTE FUNCTION pst05_fail()`,
      );
      try {
        await expect(posts.publish(user, id)).rejects.toThrow();
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER pst05_fail_${id.replace(/-/g, '')} ON credit_ledger`,
        );
      }

      expect((await posts.getPost(user, id)).status).toBe('draft');
      expect(await debits(user)).toBe(0);
      expect(await balance(user)).toBe(2);
    });

    it("never spends another account's credits", async () => {
      const rich = await newUser();
      const poor = await newUser();
      await withCredits(rich, 10);
      const id = await ready(poor);

      await expect(posts.publish(poor, id)).rejects.toBeInstanceOf(InsufficientCreditsException);
      expect(await balance(rich)).toBe(10);
    });

    it('an edit after publish updates the live post, spends nothing and keeps the bar', async () => {
      const user = await newUser();
      await withCredits(user, 1);
      const id = await ready(user);
      const { post } = await posts.publish(user, id);
      expect(await balance(user)).toBe(0);

      const edited = await posts.updateDraft(user, id, {
        expectedVersion: post.version,
        title: 'A better title',
      });
      expect(edited).toMatchObject({ title: 'A better title', status: 'published' });
      expect((await posts.getPost(user, id)).title).toBe('A better title');
      // Still only the one publish debit: editing a live post is free.
      expect(await debits(user)).toBe(1);
      expect(await balance(user)).toBe(0);

      // A stale tab (the version moved with the edit) is refused...
      await expect(
        posts.updateDraft(user, id, { expectedVersion: post.version, title: 'Tab two' }),
      ).rejects.toBeInstanceOf(ConflictException);
      // ...and a live post cannot be blanked below the publish bar.
      await expect(
        posts.updateDraft(user, id, { expectedVersion: edited.version, title: '' }),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect((await posts.getPost(user, id)).title).toBe('A better title');
    });

    it('an NDA-gated post needs the owner consent box: refused without it, free of charge, published with it', async () => {
      const user = await newUser();
      await withCredits(user, 2);
      const { id, version } = await posts.createDraft(user, {
        postType: 'thesis',
        title: 'Low-cost soil sensor',
        body: 'A description that is long enough.',
        details: { accessPolicy: 'NDA_REQUIRED' },
      });
      draftIds.push(id);

      const attempt = posts.publish(user, id);
      await expect(attempt).rejects.toBeInstanceOf(UnprocessableEntityException);
      await expect(attempt).rejects.toMatchObject({ response: { missing: ['ipPublicationConsent'] } });
      expect(await debits(user)).toBe(0);

      // An old wording version is not consent to the current one.
      const stale = await posts.updateDraft(user, id, {
        expectedVersion: version,
        details: { accessPolicy: 'NDA_REQUIRED', ipPublicationConsent: '2020-01-01' },
      });
      await expect(posts.publish(user, id)).rejects.toBeInstanceOf(UnprocessableEntityException);

      await posts.updateDraft(user, id, {
        expectedVersion: stale.version,
        details: { accessPolicy: 'NDA_REQUIRED', ipPublicationConsent: '2026-11-27' },
      });
      const { post } = await posts.publish(user, id);
      expect(post.status).toBe('published');
      expect(await debits(user)).toBe(1);

      // A live gated post cannot drop the consent in an edit. Edits merge into
      // the saved details (Phase 1), so dropping it means clearing it.
      await expect(
        posts.updateDraft(user, id, {
          expectedVersion: post.version,
          details: { accessPolicy: 'NDA_REQUIRED', ipPublicationConsent: '' },
        }),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      // An edit that leaves the consent out keeps the one already given.
      const kept = await posts.updateDraft(user, id, { expectedVersion: post.version, details: { accessPolicy: 'NDA_REQUIRED' } });
      expect(kept.details).toMatchObject({ ipPublicationConsent: '2026-11-27' });
    });

    it('a post that is not gated publishes without the consent box', async () => {
      const user = await newUser();
      await withCredits(user, 1);
      const { id } = await posts.createDraft(user, {
        postType: 'thesis',
        title: 'Open hardware sensor',
        body: 'A description that is long enough.',
        details: { accessPolicy: 'PUBLIC' },
      });
      draftIds.push(id);
      expect((await posts.publish(user, id)).post.status).toBe('published');
    });
  });

  describe('publish notification', () => {
    /** The same service, with a stand-in for the notification writer. */
    const withNotifier = (write: unknown) => {
      const notifier = {
        notifyWallet: write,
        eventIdFor: (...parts: string[]) => parts.join('|'),
      } as unknown as NotificationsService;
      return new PostsService(prisma, module.get(RbacService), module.get(PostAccessService), notifier);
    };
    const settle = () => new Promise((resolve) => setImmediate(resolve));

    it('tells the publisher once, and only after the publish has been saved', async () => {
      let statusSeen: string | undefined;
      let seen: () => void = () => undefined;
      const finished = new Promise<void>((resolve) => {
        seen = resolve;
      });
      const write = jest.fn(async (input: { entityId: string }) => {
        statusSeen = (await prisma.post.findUniqueOrThrow({ where: { id: input.entityId } })).status;
        seen();
      });
      const service = withNotifier(write);
      const user = await newUser();
      await withCredits(user, 2);
      const id = await ready(user);

      await service.publish(user, id);
      await finished;

      expect(write).toHaveBeenCalledTimes(1);
      expect(write).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: user,
          kind: 'spend',
          amount: -1,
          entityType: 'post',
          entityId: id,
          eventId: `wallet_change|publish|${id}`,
        }),
      );
      expect(statusSeen).toBe('published'); // the notification saw the finished publish
    });

    it('does not notify again for a repeated publish', async () => {
      const write = jest.fn(async () => undefined);
      const service = withNotifier(write);
      const user = await newUser();
      await withCredits(user, 2);
      const id = await ready(user);

      await service.publish(user, id);
      await service.publish(user, id);
      await settle();

      expect(write).toHaveBeenCalledTimes(1);
    });

    it('does not notify when the publish is refused for lack of credits', async () => {
      const write = jest.fn(async () => undefined);
      const service = withNotifier(write);
      const user = await newUser();
      const id = await ready(user);

      await expect(service.publish(user, id)).rejects.toBeInstanceOf(InsufficientCreditsException);
      await settle();

      expect(write).not.toHaveBeenCalled();
    });

    it('keeps the publish when the notification cannot be written', async () => {
      const write = jest.fn(async () => Promise.reject(new Error('database down')));
      const service = withNotifier(write);
      const user = await newUser();
      await withCredits(user, 2);
      const id = await ready(user);

      await expect(service.publish(user, id)).resolves.toMatchObject({ charged: true });
      await settle();

      expect(await balance(user)).toBe(1);
    });
  });
});
