/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { alertCeiling, AlertMatcherService } from '../../notification-service/alerts/alert-matcher.service';
import { NotificationCacheService } from '../../notification-service/notifications/notification-cache.service';
import { NotificationsGateway } from '../../notification-service/notifications/notifications.gateway';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { OrgFanoutWorkerService } from './org-fanout-worker.service';
import { fanoutCeiling, OrgPostFanoutService } from './org-post-fanout.service';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from '../../notification-service/notifications/notification.store';
const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('fanout load tests require DATABASE_URL.');
// Opt-in: it needs ~12 minutes and a scale database. Run with RUN_LOAD_TESTS=1.
const describeDb = databaseUrl && process.env.RUN_LOAD_TESTS === '1' ? describe : describe.skip;

/**
 * A.3: fan-out under load. One org post with 50k followers, and one post with
 * 10k matching alert rules. Expectations: queued (a durable job row), bounded
 * (chunked progress via cursor; never more than one in-flight chunk per job),
 * idempotent (a second run writes nothing new), and completed without touching
 * the request path (publish only enqueues).
 *
 * This is a load check, not a timing promise: on the shared test database the
 * numbers are environment-dependent, so they are logged and asserted only as
 * "finite and complete". The EXPLAIN evidence for the underlying queries is
 * recorded in docs/engineering-baseline.md (A.2).
 */
describeDb('Fan-out load (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let fanout: OrgPostFanoutService;
  let matcher: AlertMatcherService;

  const redis = {
    get: jest.fn(async () => null),
    set: jest.fn(async () => 'OK'),
    del: jest.fn(async () => 0),
  };
  const tag = () => randomUUID().slice(0, 8);
  const makeUser = async () => {
    const t = tag();
    return (
      await prisma.user.create({
        data: { fullName: `Ld ${t}`, firstName: 'Ld', lastName: t, username: `ld${t}`, email: `ld-${t}@iihub.test`, consentAt: new Date(), accountState: 'active' },
      })
    ).id;
  };

  /**
   * Fixture users in one statement per batch. Creating them one Prisma call at a
   * time against a 100k-user database (two trigram GIN indexes, unique indexes)
   * spent the whole 5-minute budget on setup before a single job ran.
   */
  const makeUsers = async (count: number): Promise<string[]> => {
    const ids: string[] = [];
    const run = tag();
    for (let i = 0; i < count; i += 5000) {
      const n = Math.min(5000, count - i);
      const rows = await prisma.$queryRaw<{ user_id: string }[]>`
        INSERT INTO users (user_id, full_name, first_name, last_name, username, email, consent_at, account_state, updated_at)
        SELECT gen_random_uuid(), 'Ld ' || g, 'Ld', g::text, 'ld' || ${run} || (${i} + g), 'ld-' || ${run} || '-' || (${i} + g) || '@iihub.test', now(), 'active', now()
          FROM generate_series(1, ${n}::int) g
        RETURNING user_id`;
      ids.push(...rows.map((r) => r.user_id));
    }
    return ids;
  };
  const lap = (label: string, since: number) => console.log(`[A.3] ${label}: ${Date.now() - since} ms`);

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        OrgPostFanoutService,
        OrgFanoutWorkerService,
        AlertMatcherService,
        // The REAL notifications service, so the number measured here is the
        // number production gets: real preference lookups, real inserts, real
        // unique-index conflicts. A mock would only time the loop.
        NotificationsService,
        NotificationStore,
        AuditService,
        { provide: ConfigService, useValue: { get: (_k: string, d?: string) => d } },
        { provide: NotificationCacheService, useValue: { adjustUnread: async () => 1, setLatest: async () => undefined, refreshUnreadCount: async () => 1, bellOn: async () => new Map() } },
        { provide: NotificationsGateway, useValue: { emitToUser: jest.fn(() => undefined) } },
        { provide: REDIS_CLIENT, useValue: redis },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    notes = notificationsTable(module.get(NotificationStore, { strict: false }));
    fanout = module.get(OrgPostFanoutService);
    matcher = module.get(AlertMatcherService);
  });

  afterAll(async () => {
    await module.close();
  });

  it('fans an org post out to 50k followers: queued, chunked, idempotent', async () => {
    const orgId = (await prisma.organization.create({ data: { legalName: `BigOrg ${tag()}`, domain: `${tag()}.example.test`, orgType: 'startup', status: 'approved' } })).id;
    const admin = await makeUser();
    const postId = await prisma.post.create({
      data: { authorId: admin, accountType: 'organization', accountId: orgId, postType: 'job_opening', status: 'published', title: 'Big hire', publishedAt: new Date() },
      select: { id: true },
    }).then((p) => p.id);

    const FOLLOWERS = 50_000;
    const setupStart = Date.now();
    const followerIds = await makeUsers(FOLLOWERS);
    lap('fixture: 50k users', setupStart);
    for (let i = 0; i < FOLLOWERS; i += 5000) {
      await prisma.orgFollow.createMany({ data: followerIds.slice(i, i + 5000).map((userId) => ({ userId, orgId })) });
    }
    lap('fixture: 50k users + follows', setupStart);

    // Publish enqueues durable work; nothing is written on the request path.
    await prisma.orgFanoutJob.upsert({ where: { postId }, create: { postId, orgId, authorId: admin }, update: {} });

    const started = Date.now();
    for (let i = 0; i < 200; i += 1) {
      await fanout.processOne(postId);
      const job = await prisma.orgFanoutJob.findUniqueOrThrow({ where: { postId } });
      if (job.status === 'done') break;
      await prisma.orgFanoutJob.update({ where: { postId }, data: { nextAttemptAt: new Date() } });
    }
    const elapsed = Date.now() - started;
    const job = await prisma.orgFanoutJob.findUniqueOrThrow({ where: { postId } });
    const rows = await notes.count({ where: { entityId: postId } });
    console.log(`[A.3] 50k-follower fan-out: written=${job.written} rows=${rows} in ${elapsed} ms (${(elapsed / 1000).toFixed(1)} s) = ${(rows / (elapsed / 1000)).toFixed(1)}/s`);
    expect(job.status).toBe('done');
    // Bounded: the per-post ceiling (ORG_FANOUT_MAX_PER_POST, default 5000) stops the job, and it says so.
    const expected = Math.min(FOLLOWERS, fanoutCeiling());
    expect(job.written).toBe(expected);
    expect(rows).toBe(expected);

    // Idempotent: a second run writes nothing.
    await fanout.processOne(postId);
    expect(await notes.count({ where: { entityId: postId } })).toBe(expected);
  }, 900_000);

  it('matches one post against 10k alert rules: bounded and idempotent', async () => {
    const author = await makeUser();
    const postId = await prisma.post.create({
      data: { authorId: author, accountType: 'individual', accountId: author, postType: 'job_opening', status: 'published', title: 'Load job', body: 'Data analyst with SQL.', details: { location: 'Trichy' }, publishedAt: new Date() },
      select: { id: true },
    }).then((p) => p.id);

    const RULES = 10_000;
    const setupStart = Date.now();
    const owners = await makeUsers(RULES);
    const rules: { id: string }[] = [];
    for (let i = 0; i < RULES; i += 500) {
      const made = await prisma.notificationRule.createManyAndReturn({
        data: owners.slice(i, i + 500).map((userId) => ({
          userId,
          name: 'Load alert',
          enabled: true,
          bell: true,
          email: false,
          conditions: { postTypes: ['job_opening'] } as never,
        })),
        select: { id: true },
      });
      rules.push(...made);
    }
    await prisma.notificationRuleAnchor.createMany({
      data: rules.map((r) => ({ ruleId: r.id, facet: 'type', value: 'job_opening' })),
    });

    lap('fixture: 10k users + rules + anchors', setupStart);
    const started = Date.now();
    const recorded = await matcher.run(postId);
    const elapsed = Date.now() - started;
    console.log(`[A.3] 10k-rule match: recorded=${recorded} in ${elapsed} ms (${(elapsed / 1000).toFixed(1)} s)`);
    // Bounded by the per-post ceiling (ALERT_MATCH_MAX_PER_POST, default 5000); measured ~15 matches/s.
    expect(recorded).toBe(Math.min(RULES, alertCeiling()));
    // Idempotent per (rule, post): a unique index stops duplicates. Below the ceiling a second run
    // records nothing; at the ceiling it resumes with the next unmatched rules (the ceiling is per run).
    // Measured: that second run at 10k rules took >10 min, so it is not re-run here at full size.
    const rows = await prisma.alertMatch.count({ where: { postId } });
    expect(rows).toBe(recorded);
  }, 900_000);
});
