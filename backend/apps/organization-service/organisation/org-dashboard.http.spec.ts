// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { AuditModule } from '../../../libs/audit/audit.module';
import { AuthModule } from '../../identity-service/auth/auth.module';
import type { Prisma } from '../../../libs/database/generated/prisma/client';
import { SessionService } from '../../identity-service/auth/session/session.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { RedisModule } from '../../../libs/cache/redis.module';
import { DASHBOARD_RECENT_CREDITS, DASHBOARD_TREND_DAYS } from './org-dashboard.service';
import { OrganisationModule } from './organisation.module';

const describeStack = describeWithDatabaseAndRedis('Organisation dashboard');

type AccountType = 'individual' | 'organization' | 'institution';

/**
 * GET /api/org/dashboard over HTTP with real rows: every figure is checked
 * against what was inserted, and a second organisation's activity proves the
 * counts never cross accounts. Rows are left behind on purpose: credit_ledger
 * is append-only and its rows pin their posts (FK RESTRICT); every id is unique.
 */
describeStack('Organisation dashboard (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  let counter = 0;

  const makeUser = async (accountType: AccountType = 'individual', accountState = 'active') => {
    const tag = `${++counter}`;
    const user = await prisma.user.create({
      data: {
        fullName: `Dash ${tag}`,
        firstName: 'Dash',
        username: `dash${tag}${suffix}`,
        email: `dash-${tag}-${suffix}@iihub.test`,
        consentAt: new Date(),
        accountType,
        accountState,
        emailVerified: true,
      },
    });
    return user.id;
  };

  const makeOrgWithAdmin = async (accountState = 'active') => {
    const org = await prisma.organization.create({
      data: {
        legalName: `Dash Org ${++counter}`,
        domain: `dash-${counter}-${suffix}.example`,
        orgType: 'startup',
        status: 'approved',
      },
    });
    const admin = await makeUser('organization', accountState);
    await prisma.orgMember.create({
      data: { orgId: org.id, userId: admin, role: 'admin', status: 'active', designation: 'Head of HR' },
    });
    return { orgId: org.id, admin };
  };

  const audit = (
    entityType: 'organization' | 'institution',
    entityId: string,
    action: string,
    at: string,
    newValue: Prisma.InputJsonObject | null = null,
  ) =>
    prisma.auditLog.create({
      data: {
        actorType: 'system',
        action,
        entityType,
        entityId,
        timestamp: new Date(at),
        ...(newValue ? { newValue } : {}),
      },
    });

  const makePost = (
    accountType: AccountType,
    accountId: string,
    authorId: string,
    status: 'draft' | 'published',
    extra: { deletedAt?: Date; title?: string } = {},
  ) =>
    prisma.post.create({
      data: {
        accountType,
        accountId,
        authorId,
        postType: 'internship_opening',
        status,
        title: extra.title ?? (status === 'published' ? 'Embedded Systems Intern' : null),
        publishedAt: status === 'published' ? new Date() : null,
        deletedAt: extra.deletedAt ?? null,
      },
    });

  const tokenFor = async (userId: string) => (await sessions.createSession(userId)).accessToken;

  // Not async: a supertest request is thenable, so awaiting it would send it.
  const getAs = (path: string) => (token: string | null, query = '') => {
    const req = request(app.getHttpServer()).get(`${path}${query}`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };
  const dashboard = getAs('/api/org/dashboard');
  const verification = getAs('/api/org/verification');

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'org-dashboard-spec-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        OrganisationModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe('figures', () => {
    let orgId = '';
    let admin = '';
    let published1 = '';
    let published2 = '';
    let fanIds: string[] = [];

    beforeAll(async () => {
      ({ orgId, admin } = await makeOrgWithAdmin());
      const fans = [await makeUser(), await makeUser(), await makeUser()];
      fanIds = fans;

      published1 = (await makePost('organization', orgId, admin, 'published', { title: 'First' })).id;
      published2 = (await makePost('organization', orgId, admin, 'published', { title: 'Second' })).id;
      await makePost('organization', orgId, admin, 'draft');
      await makePost('organization', orgId, admin, 'draft');
      await makePost('organization', orgId, admin, 'draft');
      // A deleted post and its engagement count for nothing.
      const deleted = await makePost('organization', orgId, admin, 'published', {
        deletedAt: new Date(),
      });

      // 3 likes and 1 reshare on post 1; 1 like on post 2; 1 like on the deleted post.
      for (const fan of fans) await prisma.postLike.create({ data: { postId: published1, userId: fan } });
      await prisma.postLike.create({ data: { postId: published2, userId: fans[0] } });
      await prisma.postLike.create({ data: { postId: deleted.id, userId: fans[0] } });
      await prisma.postReshare.create({ data: { postId: published1, userId: fans[1] } });
      // 2 live comments and 1 deleted comment on post 2.
      await prisma.postComment.create({ data: { postId: published2, authorId: fans[0], body: 'Great' } });
      await prisma.postComment.create({ data: { postId: published2, authorId: fans[1], body: 'Applied' } });
      await prisma.postComment.create({
        data: { postId: published2, authorId: fans[2], body: 'removed', deletedAt: new Date() },
      });

      // Credits: +10, +5, then one publish debit = 14.
      await prisma.creditLedger.create({
        data: { accountType: 'organization', accountId: orgId, amount: 10, reason: 'top_up' },
      });
      await prisma.creditLedger.create({
        data: { accountType: 'organization', accountId: orgId, amount: 5, reason: 'top_up' },
      });
      await prisma.creditLedger.create({
        data: {
          accountType: 'organization',
          accountId: orgId,
          amount: -1,
          reason: 'publish',
          postId: published1,
          createdBy: admin,
        },
      });

      // Another organisation's activity, which must never appear above.
      const other = await makeOrgWithAdmin();
      const otherPost = await makePost('organization', other.orgId, other.admin, 'published');
      await prisma.postLike.create({ data: { postId: otherPost.id, userId: fans[2] } });
      await prisma.creditLedger.create({
        data: { accountType: 'organization', accountId: other.orgId, amount: 50, reason: 'top_up' },
      });
    });

    it('counts exactly this organisation’s posts, engagement and credits', async () => {
      const res = await dashboard(await tokenFor(admin)).expect(200);

      expect(res.body).toMatchObject({
        kind: 'organization',
        accountId: orgId,
        posts: { published: 2, drafts: 3 },
        engagement: { likes: 4, comments: 2, reshares: 1 },
        credits: { balance: 14 },
      });
    });

    it('lists its posts newest change first, with per-post engagement', async () => {
      await prisma.post.update({ where: { id: published1 }, data: { title: 'First (edited)' } });

      const { body } = await dashboard(await tokenFor(admin)).expect(200);

      expect(body.recentPosts).toHaveLength(5); // 2 published + 3 drafts; the deleted post is not listed
      expect(body.recentPosts[0]).toMatchObject({
        id: published1,
        title: 'First (edited)',
        postType: 'internship_opening',
        status: 'published',
        likes: 3,
        comments: 0,
        reshares: 1,
      });
      expect(body.recentPosts.find((p: { id: string }) => p.id === published2)).toMatchObject({
        likes: 1,
        comments: 2,
        reshares: 0,
      });
    });

    it('counts followers and today\'s new activity, kept by the database', async () => {
      for (const fan of fanIds.slice(0, 2)) {
        await prisma.orgFollow.create({ data: { userId: fan, orgId } });
      }

      const { body } = await dashboard(await tokenFor(admin)).expect(200);

      expect(body.followers).toBe(2);
      expect(body.trend).toHaveLength(DASHBOARD_TREND_DAYS);
      const today = body.trend[body.trend.length - 1];
      // Today's NEW activity. The post created already deleted never counts,
      // nor does the deleted comment: 4 likes, 2 reviews, 1 reshare,
      // 2 follows, 2 posts published.
      expect(today).toMatchObject({ likes: 4, comments: 2, reshares: 1, follows: 2, posts: 2 });
      expect(body.week.current).toEqual({ likes: 4, comments: 2, reshares: 1, follows: 2, posts: 2, applications: 0 });
      expect(body.week.previous).toEqual({ likes: 0, comments: 0, reshares: 0, follows: 0, posts: 0, applications: 0 });

      // An unfollow lowers the total at once; today's activity keeps the follow.
      await prisma.orgFollow.deleteMany({ where: { orgId, userId: fanIds[1] } });
      const after = (await dashboard(await tokenFor(admin)).expect(200)).body;
      expect(after.followers).toBe(1);
      expect(after.trend[after.trend.length - 1].follows).toBe(2);
    });

    it('ranks top posts by likes + 2 x reviews + 3 x reshares', async () => {
      const { body } = await dashboard(await tokenFor(admin)).expect(200);

      // First: 3 likes + 1 reshare = 6; Second: 1 like + 2 reviews = 5.
      expect(body.topPosts.map((p: { id: string; score: number }) => [p.id, p.score])).toEqual([
        [published1, 6],
        [published2, 5],
      ]);
    });

    it('lists the latest credit entries, newest first', async () => {
      const { body } = await dashboard(await tokenFor(admin)).expect(200);

      expect(body.credits.recent.length).toBeLessThanOrEqual(DASHBOARD_RECENT_CREDITS);
      expect(body.credits.recent[0]).toMatchObject({ amount: -1, reason: 'publish', postId: published1 });
      expect(body.credits.recent.map((c: { amount: number }) => c.amount).sort()).toEqual([-1, 10, 5].sort());
    });
  });

  describe('applications and per-post insights', () => {
    it('counts active applications and those still to review, kept by the database', async () => {
      const { orgId, admin } = await makeOrgWithAdmin();
      const opening = await makePost('organization', orgId, admin, 'published', { title: 'Firmware intern' });
      const applicants = [await makeUser(), await makeUser(), await makeUser()];
      const apply = (userId: string, status = 'submitted') =>
        prisma.postApplication.create({ data: { postId: opening.id, applicantId: userId, status } });

      const a1 = await apply(applicants[0]);
      await apply(applicants[1]);
      const a3 = await apply(applicants[2]);
      let body = (await dashboard(await tokenFor(admin)).expect(200)).body;
      expect(body.applications).toEqual({ total: 3, pending: 3 });
      expect(body.week.current.applications).toBe(3);
      expect(body.trend[body.trend.length - 1].applications).toBe(3);

      // Shortlisting leaves the total and lowers "to review"; a withdrawal leaves both.
      await prisma.postApplication.update({ where: { id: a1.id }, data: { status: 'shortlisted' } });
      await prisma.postApplication.update({ where: { id: a3.id }, data: { status: 'withdrawn' } });
      body = (await dashboard(await tokenFor(admin)).expect(200)).body;
      expect(body.applications).toEqual({ total: 2, pending: 1 });
      // Today's NEW applications stay as they arrived.
      expect(body.week.current.applications).toBe(3);
    });

    it('answers insights only for the caller\'s own posts', async () => {
      const mine = await makeOrgWithAdmin();
      const theirs = await makeOrgWithAdmin();
      const ours = await makePost('organization', mine.orgId, mine.admin, 'published');
      const other = await makePost('organization', theirs.orgId, theirs.admin, 'published');
      const fan = await makeUser();
      await prisma.postLike.create({ data: { postId: ours.id, userId: fan } });
      await prisma.postApplication.create({ data: { postId: ours.id, applicantId: fan, status: 'submitted' } });
      await prisma.postLike.create({ data: { postId: other.id, userId: fan } });

      const insights = getAs('/api/org/post-insights');
      const res = await insights(await tokenFor(mine.admin), `?ids=${ours.id},${other.id}`).expect(200);
      expect(res.body).toEqual({
        insights: { [ours.id]: { likes: 1, comments: 0, reshares: 0, applications: 1 } },
      });

      await insights(await tokenFor(mine.admin), '?ids=not-a-uuid').expect(400);
      await insights(await tokenFor(mine.admin), '').expect(400);
      await insights(await tokenFor(await makeUser()), `?ids=${ours.id}`).expect(403);
      await insights(null, `?ids=${ours.id}`).expect(401);
    });
  });

  it('a new organisation sees zeros, not invented numbers', async () => {
    const { admin, orgId } = await makeOrgWithAdmin();
    const { fullName } = await prisma.user.findUniqueOrThrow({ where: { id: admin } });

    const { body } = await dashboard(await tokenFor(admin)).expect(200);
    const empty = { likes: 0, comments: 0, reshares: 0, follows: 0, posts: 0, applications: 0 };
    expect(body).toEqual({
      kind: 'organization',
      accountId: orgId,
      viewer: { name: fullName, designation: 'Head of HR', role: 'admin' },
      members: { active: 1 },
      activity: [],
      posts: { published: 0, drafts: 0 },
      engagement: { likes: 0, comments: 0, reshares: 0 },
      followers: 0,
      trend: expect.any(Array),
      applications: { total: 0, pending: 0 },
      people: { current: 0, past: 0 },
      associations: null,
      week: { current: empty, previous: empty },
      topPosts: [],
      credits: { balance: 0, recent: [] },
      recentPosts: [],
    });
    expect(body.trend).toHaveLength(DASHBOARD_TREND_DAYS);
    expect(body.trend.every((d: Record<string, unknown>) => d.likes === 0 && d.follows === 0)).toBe(true);
  });

  it('works for an institution admin, on the institution’s own account', async () => {
    const inst = await prisma.institution.create({
      data: { name: `Dash College ${suffix}`, type: 'college', status: 'approved' },
    });
    const admin = await makeUser('institution');
    await prisma.institutionMember.create({
      data: { institutionId: inst.institutionId, userId: admin, role: 'admin', status: 'active' },
    });
    await makePost('institution', inst.institutionId, admin, 'draft');

    const { body } = await dashboard(await tokenFor(admin)).expect(200);

    expect(body).toMatchObject({
      kind: 'institution',
      accountId: inst.institutionId,
      posts: { published: 0, drafts: 1 },
      followers: null,
      people: { current: 0, past: 0 },
      associations: { active: 0, pending: 0 },
    });
  });

  it('reports the linked-people head count from the kept counters', async () => {
    const inst = await prisma.institution.create({
      data: { name: `People College ${suffix}`, type: 'college', status: 'approved' },
    });
    const admin = await makeUser('institution');
    await prisma.institutionMember.create({
      data: { institutionId: inst.institutionId, userId: admin, role: 'admin', status: 'active' },
    });
    await prisma.accountStats.upsert({
      where: { accountType_accountId: { accountType: 'institution', accountId: inst.institutionId } },
      create: { accountType: 'institution', accountId: inst.institutionId, peopleCurrent: 7, peoplePast: 3 },
      update: { peopleCurrent: 7, peoplePast: 3 },
    });

    const { body } = await dashboard(await tokenFor(admin)).expect(200);
    expect(body.people).toEqual({ current: 7, past: 3 });
  });

  describe('activity', () => {
    it('lists this organisation’s own events and published posts, newest first', async () => {
      const { admin, orgId } = await makeOrgWithAdmin();
      await audit('organization', orgId, 'org_register', '2026-10-01T10:00:00Z');
      await audit('organization', orgId, 'org_domain_verified', '2026-10-01T10:05:00Z');
      await audit('organization', orgId, 'suspend', '2026-10-05T10:00:00Z', {
        status: 'suspended', action: 'suspend', reason: 'Logo misuse',
      });
      await audit('organization', orgId, 'approve', '2026-10-06T10:00:00Z', {
        status: 'approved', action: 'reinstate', reason: null,
      });
      // Internal note for the platform team: never shown to the organisation.
      await audit('organization', orgId, 'org_duplicate_name_flag', '2026-10-07T10:00:00Z');
      const post = await makePost('organization', orgId, admin, 'published', { title: 'Hiring interns' });
      await prisma.post.update({ where: { id: post.id }, data: { publishedAt: new Date('2026-10-08T10:00:00Z') } });
      // A draft is not an event.
      await makePost('organization', orgId, admin, 'draft');

      // Another organisation's events must not leak in.
      const other = await makeOrgWithAdmin();
      await audit('organization', other.orgId, 'reject', '2026-10-09T10:00:00Z', { reason: 'Other org' });

      const { body } = await dashboard(await tokenFor(admin)).expect(200);

      expect(body.activity).toEqual([
        { kind: 'post_published', at: '2026-10-08T10:00:00.000Z', postId: post.id, title: 'Hiring interns' },
        { kind: 'reinstated', at: '2026-10-06T10:00:00.000Z' },
        { kind: 'suspended', at: '2026-10-05T10:00:00.000Z', reason: 'Logo misuse' },
        { kind: 'domain_verified', at: '2026-10-01T10:05:00.000Z' },
        { kind: 'registered', at: '2026-10-01T10:00:00.000Z' },
      ]);
    });

    it('labels a first approval as approved and keeps a rejection reason', async () => {
      const { admin, orgId } = await makeOrgWithAdmin();
      await audit('organization', orgId, 'reject', '2026-10-02T10:00:00Z', {
        status: 'rejected', action: 'reject', reason: 'Domain does not match',
      });
      await audit('organization', orgId, 'approve', '2026-10-03T10:00:00Z', {
        status: 'approved', action: 'approve', reason: null,
      });

      const { body } = await dashboard(await tokenFor(admin)).expect(200);

      expect(body.activity).toEqual([
        { kind: 'approved', at: '2026-10-03T10:00:00.000Z' },
        { kind: 'rejected', at: '2026-10-02T10:00:00.000Z', reason: 'Domain does not match' },
      ]);
    });
  });

  describe('GET /api/org/verification', () => {
    it('a new organisation: its real status, the method, and no history yet', async () => {
      const { admin, orgId } = await makeOrgWithAdmin();
      const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });

      await verification(await tokenFor(admin)).expect(200, {
        kind: 'organization',
        status: 'approved',
        verified: false,
        domain: org.domain,
        statusReason: null,
        method: 'work_email_domain',
        registeredAt: org.createdAt.toISOString(),
        domainVerifiedAt: null,
        history: [],
      });
    });

    it('the full history, newest first, with the reason the platform team gave', async () => {
      const { admin, orgId } = await makeOrgWithAdmin();
      await prisma.organization.update({
        where: { id: orgId },
        data: { status: 'suspended', verified: true, rejectionReason: 'Logo misuse' },
      });
      await audit('organization', orgId, 'org_register', '2026-10-01T10:00:00Z');
      await audit('organization', orgId, 'org_domain_verified', '2026-10-01T10:05:00Z');
      await audit('organization', orgId, 'reject', '2026-10-02T10:00:00Z', { reason: 'Domain does not match' });
      await audit('organization', orgId, 'approve', '2026-10-03T10:00:00Z', { action: 'approve' });
      await audit('organization', orgId, 'org_domain_verified', '2026-10-04T10:00:00Z');
      await audit('organization', orgId, 'suspend', '2026-10-05T10:00:00Z', { reason: 'Logo misuse' });
      await audit('organization', orgId, 'org_duplicate_name_flag', '2026-10-06T10:00:00Z');
      const other = await makeOrgWithAdmin();
      await audit('organization', other.orgId, 'reject', '2026-10-07T10:00:00Z', { reason: 'Other org' });

      const { body } = await verification(await tokenFor(admin)).expect(200);

      expect(body).toMatchObject({
        status: 'suspended',
        verified: true,
        statusReason: 'Logo misuse',
        // The FIRST proof of the domain, not the latest.
        domainVerifiedAt: '2026-10-01T10:05:00.000Z',
      });
      expect(body.history).toEqual([
        { kind: 'suspended', at: '2026-10-05T10:00:00.000Z', reason: 'Logo misuse' },
        { kind: 'domain_verified', at: '2026-10-04T10:00:00.000Z' },
        { kind: 'approved', at: '2026-10-03T10:00:00.000Z' },
        { kind: 'rejected', at: '2026-10-02T10:00:00.000Z', reason: 'Domain does not match' },
        { kind: 'domain_verified', at: '2026-10-01T10:05:00.000Z' },
        { kind: 'registered', at: '2026-10-01T10:00:00.000Z' },
      ]);
    });

    it('works for an institution, on the institution’s own row', async () => {
      const inst = await prisma.institution.create({
        data: { name: `Verif College ${suffix}`, type: 'college', status: 'pending_approval', domain: `verif-${suffix}.edu` },
      });
      const admin = await makeUser('institution');
      await prisma.institutionMember.create({
        data: { institutionId: inst.institutionId, userId: admin, role: 'admin', status: 'active' },
      });
      await audit('institution', inst.institutionId, 'org_register', '2026-10-01T10:00:00Z');

      const { body } = await verification(await tokenFor(admin)).expect(200);

      expect(body).toMatchObject({
        kind: 'institution',
        status: 'pending_approval',
        domain: `verif-${suffix}.edu`,
        history: [{ kind: 'registered', at: '2026-10-01T10:00:00.000Z' }],
      });
    });

    it('has the same access rule as the dashboard', async () => {
      await verification(null).expect(401);
      await verification(await tokenFor(await makeUser())).expect(403);
      await verification(await tokenFor(await makeUser('organization'))).expect(404);
      const pending = await makeOrgWithAdmin('pending_approval');
      await verification(await tokenFor(pending.admin)).expect(403);
      const { admin } = await makeOrgWithAdmin();
      await verification(await tokenFor(admin), `?orgId=${randomUUID()}`).expect(400);
    });
  });

  describe('access', () => {
    it('signed out -> 401', async () => {
      await dashboard(null).expect(401);
    });

    it('an individual account -> 403, even with posts of its own', async () => {
      const person = await makeUser();
      await makePost('individual', person, person, 'draft');
      await dashboard(await tokenFor(person)).expect(403);
    });

    it('an organisation account that is not active -> 403', async () => {
      const { admin } = await makeOrgWithAdmin('pending_approval');
      await dashboard(await tokenFor(admin)).expect(403);
    });

    it('an organisation account with no active admin membership -> 404', async () => {
      await dashboard(await tokenFor(await makeUser('organization'))).expect(404);
    });

    it('refuses any query parameter - there is nothing to point at another account', async () => {
      const { admin } = await makeOrgWithAdmin();
      await dashboard(await tokenFor(admin), `?accountId=${randomUUID()}`).expect(400);
    });
  });
});
