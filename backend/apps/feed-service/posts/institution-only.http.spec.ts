// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, expect, it, jest } from '@jest/globals';
import { Global, INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { AcademicModule } from '../../organization-service/academic/academic.module';
import { ApplicationsModule } from '../../post-service/applications/applications.module';
import { AuditModule } from '../../../libs/audit/audit.module';
import { AuthModule } from '../../identity-service/auth/auth.module';
import { SessionService } from '../../identity-service/auth/session/session.service';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { OTP_PROVIDER } from '../../identity-service/otp/otp.constants';
import type { OtpProvider } from '../../identity-service/otp/otp-provider.interface';
import { PeopleModule } from '../../profile-service/people/people.module';
import { PostModule } from '../../post-service/post/post.module';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { OpenSearchClient } from '../../../libs/search/opensearch.client';
import { SearchModule } from '../../../libs/search/search.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { RedisModule } from '../../../libs/cache/redis.module';
import { PostsModule } from './posts.module';

const describeStack = describeWithDatabaseAndRedis('Institution-only posts');

const noOpOtp: OtpProvider = {
  name: 'noop-otp',
  sendEmail: jest.fn(async () => undefined),
  sendSms: jest.fn(async () => undefined),
};

@Global()
@Module({
  providers: [{ provide: OpenSearchClient, useValue: { isEnabled: () => false } }],
  exports: [OpenSearchClient],
})
class FakeSearchModule {}

/**
 * Institution-only posts over HTTP with real rows. One institution publishes
 * a project for its own people; every reader route answers it for the
 * institution's members and ACTIVE associations, and answers exactly like a
 * missing post (404, or absent from a list) for everyone else - another
 * institution's student, a pending or withdrawn association, a stranger.
 * Also: only institutions can choose it, a change of audience is audited,
 * and the institution's academic lists carry course levels and patents.
 */
describeStack('Institution-only posts (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  let counter = 0;

  const makeUser = async (accountType = 'individual') => {
    const tag = `${++counter}`;
    return (
      await prisma.user.create({
        data: {
          fullName: `Io ${tag}`,
          firstName: 'Io',
          username: `io${tag}${suffix}`,
          email: `io-${tag}-${suffix}@iihub.test`,
          consentAt: new Date(),
          accountType,
          accountState: 'active',
          emailVerified: true,
          dateOfBirth: new Date(Date.UTC(1998, 1, 1)),
        },
      })
    ).id;
  };
  const token = async (userId: string) => (await sessions.createSession(userId)).accessToken;
  const as = (t: string) => ({ authorization: `Bearer ${t}` });
  const api = () => request(app.getHttpServer());

  const makeInstitution = async () => {
    const slug = `io-col-${++counter}-${suffix}`;
    const inst = await prisma.institution.create({
      data: { name: `Heber ${counter} ${suffix}`, type: 'college', status: 'approved', verified: true, domain: `${slug}.test`, slug },
    });
    const admin = await makeUser('institution');
    await prisma.institutionMember.create({
      data: { institutionId: inst.institutionId, userId: admin, role: 'admin', status: 'active' },
    });
    return { id: inst.institutionId, slug, admin, token: await token(admin) };
  };

  const associate = async (institutionId: string, status: string) => {
    const userId = await makeUser();
    const closed = status === 'rejected' || status === 'withdrawn';
    await prisma.institutionAssociation.create({
      data: {
        institutionId,
        userId,
        relationshipType: 'current_student',
        status,
        initiatedBy: 'student',
        ...(closed ? { endedBy: 'student', endedAt: new Date() } : {}),
      },
    });
    return { id: userId, token: await token(userId) };
  };

  let inst: Awaited<ReturnType<typeof makeInstitution>>;
  let other: Awaited<ReturnType<typeof makeInstitution>>;
  let student: { id: string; token: string };
  let viewers: Record<'otherStudent' | 'pending' | 'withdrawn' | 'stranger', { id: string; token: string }>;
  let projectId = '';
  let publicId = '';
  const title = `Smart irrigation ${suffix}`;

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'institution-only-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        NotificationsModule,
        RedisModule,
        AuthModule,
        PostModule,
        PostsModule,
        PeopleModule,
        ApplicationsModule,
        AcademicModule,
      ],
      providers: [{ provide: OpenSearchClient, useValue: { isEnabled: () => false } }],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(noOpOtp)
      .overrideProvider(OpenSearchClient)
      .useValue({ isEnabled: () => false })
      .overrideModule(SearchModule)
      .useModule(FakeSearchModule)
      .useMocker((token) => {
        if (token === OpenSearchClient) return { isEnabled: () => false };
        return undefined;
      })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);

    inst = await makeInstitution();
    other = await makeInstitution();
    student = await associate(inst.id, 'active');
    const strangerId = await makeUser();
    viewers = {
      otherStudent: await associate(other.id, 'active'),
      pending: await associate(inst.id, 'pending'),
      withdrawn: await associate(inst.id, 'withdrawn'),
      stranger: { id: strangerId, token: await token(strangerId) },
    };

    const base = {
      accountType: 'institution',
      accountId: inst.id,
      authorId: inst.admin,
      status: 'published',
      publishedAt: new Date(),
      body: 'A project for our own students.',
    };
    projectId = (
      await prisma.post.create({ data: { ...base, postType: 'ug_stem_project', title, audience: 'institution' } })
    ).id;
    publicId = (
      await prisma.post.create({ data: { ...base, postType: 'job_opening', title: `Open lab job ${suffix}`, audience: 'public' } })
    ).id;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  const feedIds = async (t: string) =>
    ((await api().get('/api/feed?limit=50').set(as(t)).expect(200)).body.posts as { id: string }[]).map((p) => p.id);
  const pageIds = async (t: string) =>
    ((await api().get(`/api/feed/page/institution/${inst.slug}`).set(as(t)).expect(200)).body.posts as { id: string }[]).map((p) => p.id);

  it('is readable by the institution and its active associations, on every reader route', async () => {
    for (const t of [inst.token, student.token]) {
      expect(await feedIds(t)).toContain(projectId);
      expect(await pageIds(t)).toContain(projectId);
      const detail = await api().get(`/api/feed/${projectId}`).set(as(t)).expect(200);
      expect(detail.body.post).toMatchObject({ id: projectId, audience: 'institution' });
      await api().get(`/api/feed/${projectId}/comments`).set(as(t)).expect(200);
    }
    await api().post(`/api/feed/${projectId}/like`).set(as(student.token)).expect(200);
    await api().post(`/api/feed/${projectId}/comments`).set(as(student.token)).send({ body: 'Count me in' }).expect(201);
    const found = await api().get(`/api/search?q=${encodeURIComponent(title)}&kind=posts`).set(as(student.token)).expect(200);
    expect((found.body.items as { id: string }[]).map((p) => p.id)).toContain(projectId);
  });

  it('answers like a missing post for everyone else, also by direct request', async () => {
    for (const [who, v] of Object.entries(viewers)) {
      expect({ who, feed: (await feedIds(v.token)).includes(projectId) }).toEqual({ who, feed: false });
      expect({ who, page: (await pageIds(v.token)).includes(projectId) }).toEqual({ who, page: false });
      // The public post next to it stays visible.
      expect(await pageIds(v.token)).toContain(publicId);
      await api().get(`/api/feed/${projectId}`).set(as(v.token)).expect(404);
      await api().get(`/api/feed/${projectId}/comments`).set(as(v.token)).expect(404);
      await api().post(`/api/feed/${projectId}/like`).set(as(v.token)).expect(404);
      await api().post(`/api/feed/${projectId}/comments`).set(as(v.token)).send({ body: 'hi' }).expect(404);
      await api().get(`/api/feed/${projectId}/attachments/${randomUUID()}/file`).set(as(v.token)).expect(404);
      const state = await api().get(`/api/applications/state?postId=${projectId}`).set(as(v.token)).expect(200);
      expect(state.body.applicable).toBe(false);
      const found = await api().get(`/api/search?q=${encodeURIComponent(title)}&kind=posts`).set(as(v.token)).expect(200);
      expect((found.body.items as { id: string }[]).map((p) => p.id)).not.toContain(projectId);
    }
  });

  it('cannot be reshared out of the institution', async () => {
    await api().post(`/api/feed/${projectId}/reshare`).set(as(student.token)).expect(400);
    await api().post(`/api/feed/${publicId}/reshare`).set(as(student.token)).expect(200);
  });

  it('stops reaching a student whose association ends', async () => {
    const leaver = await associate(inst.id, 'active');
    await api().get(`/api/feed/${projectId}`).set(as(leaver.token)).expect(200);
    await prisma.institutionAssociation.updateMany({
      where: { userId: leaver.id },
      data: { status: 'withdrawn', endedBy: 'student', endedAt: new Date() },
    });
    await api().get(`/api/feed/${projectId}`).set(as(leaver.token)).expect(404);
  });

  it('is an institution choice only, and a change of audience is audited', async () => {
    const person = await token(await makeUser());
    await api()
      .post('/api/posts/drafts')
      .set(as(person))
      .send({ postType: 'ug_stem_project', title: 'Mine', audience: 'institution' })
      .expect(400);
    await api().post('/api/posts/drafts').set(as(person)).send({ postType: 'ug_stem_project', audience: 'friends' }).expect(400);

    const draft = (
      await api()
        .post('/api/posts/drafts')
        .set(as(inst.token))
        .send({ postType: 'thesis', title: 'Internal thesis', audience: 'institution' })
        .expect(201)
    ).body.post;
    expect(draft.audience).toBe('institution');
    const saved = (
      await api()
        .patch(`/api/posts/${draft.id}`)
        .set(as(inst.token))
        .send({ expectedVersion: draft.version, audience: 'public' })
        .expect(200)
    ).body.post;
    expect(saved.audience).toBe('public');
    const audit = await prisma.auditLog.findFirst({ where: { action: 'post_audience_change', entityId: draft.id } });
    expect(audit).toMatchObject({ actorId: inst.admin });
  });

  it("lists the institution's own published projects by type", async () => {
    const res = await api().get('/api/posts/published?types=ug_stem_project,thesis').set(as(inst.token)).expect(200);
    const ids = (res.body.posts as { id: string; audience: string }[]).map((p) => p.id);
    expect(ids).toContain(projectId);
    expect(ids).not.toContain(publicId);
    await api().get('/api/posts/published?types=not_a_type').set(as(inst.token)).expect(400);
  });

  it('keeps course levels and patent statistics for the institution', async () => {
    const created = await api()
      .post('/api/institution/academic/courses')
      .set(as(inst.token))
      .send({ name: 'B.Sc. Computer Science', type: 'degree', duration: '3 years', level: 'ug' })
      .expect(201);
    expect(created.body.level).toBe('ug');
    await api()
      .post('/api/institution/academic/courses')
      .set(as(inst.token))
      .send({ name: 'Bad', type: 'degree', duration: '3 years', level: 'masters' })
      .expect(400);
    const moved = await api()
      .patch(`/api/institution/academic/courses/${created.body.id}`)
      .set(as(inst.token))
      .send({ level: 'pg' })
      .expect(200);
    expect(moved.body.level).toBe('pg');

    const empty = await api().get('/api/institution/academic').set(as(inst.token)).expect(200);
    expect(empty.body.patents).toEqual({ filed: 0, published: 0, granted: 0, updatedAt: null });

    await api().put('/api/institution/academic/patents').set(as(inst.token)).send({ filed: -1, published: 0, granted: 0 }).expect(400);
    await api().put('/api/institution/academic/patents').set(as(inst.token)).send({ filed: 1.5, published: 0, granted: 0 }).expect(400);
    const saved = await api()
      .put('/api/institution/academic/patents')
      .set(as(inst.token))
      .send({ filed: 642, published: 503, granted: 0 })
      .expect(200);
    expect(saved.body).toMatchObject({ filed: 642, published: 503, granted: 0 });
    const after = await api().get('/api/institution/academic').set(as(inst.token)).expect(200);
    expect(after.body.patents).toMatchObject({ filed: 642, published: 503, granted: 0 });
    expect(await prisma.auditLog.count({ where: { action: 'institution_patents_update', entityId: inst.id } })).toBe(1);

    // Another account cannot write them.
    await api().put('/api/institution/academic/patents').set(as(student.token)).send({ filed: 1, published: 1, granted: 1 }).expect(403);
  });
});
