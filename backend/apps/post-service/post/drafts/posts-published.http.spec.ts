// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../../test/support/integration-gates';
import { AuditModule } from '../../../../libs/audit/audit.module';
import { AuthModule } from '../../../identity-service/auth/auth.module';
import { SessionService } from '../../../identity-service/auth/session/session.service';
import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { RedisModule } from '../../../../libs/cache/redis.module';
import { PostModule } from '../post.module';

const describeStack = describeWithDatabaseAndRedis('Published posts list');

type AccountType = 'individual' | 'organization';

/**
 * GET /api/posts/published against real rows: the account's own published
 * posts only, newest first, with exact engagement counts and paging.
 */
describeStack('GET /api/posts/published (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let storageRoot = '';
  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  let counter = 0;

  const makeUser = async (accountType: AccountType = 'individual') => {
    const tag = `${++counter}`;
    return (
      await prisma.user.create({
        data: {
          fullName: `Pub ${tag}`,
          firstName: 'Pub',
          username: `pub${tag}${suffix}`,
          email: `pub-${tag}-${suffix}@iihub.test`,
          consentAt: new Date(),
          accountType,
          accountState: 'active',
          emailVerified: true,
        },
      })
    ).id;
  };

  const makePost = (
    accountType: AccountType,
    accountId: string,
    authorId: string,
    status: 'draft' | 'published',
    publishedAt: string | null = null,
    extra: { deletedAt?: Date; title?: string } = {},
  ) =>
    prisma.post.create({
      data: {
        accountType,
        accountId,
        authorId,
        postType: 'job_opening',
        status,
        title: extra.title ?? (status === 'published' ? 'A published post' : null),
        publishedAt: publishedAt ? new Date(publishedAt) : null,
        deletedAt: extra.deletedAt ?? null,
      },
    });

  const tokenFor = async (userId: string) => (await sessions.createSession(userId)).accessToken;
  // Not async: a supertest request is thenable, so awaiting it would send it.
  const published = (token: string | null, query = '') => {
    const req = request(app.getHttpServer()).get(`/api/posts/published${query}`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'posts-published-spec-secret';
    storageRoot = await mkdtemp(path.join(tmpdir(), 'iihub-published-'));
    process.env.POST_ATTACHMENTS_DIR = storageRoot;
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        PostModule,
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
    await rm(storageRoot, { recursive: true, force: true });
    delete process.env.POST_ATTACHMENTS_DIR;
  });

  it('an individual sees only their own published posts, newest first, with engagement', async () => {
    const me = await makeUser();
    const fans = [await makeUser(), await makeUser()];
    const older = await makePost('individual', me, me, 'published', '2026-10-01T10:00:00Z', { title: 'Older' });
    const newer = await makePost('individual', me, me, 'published', '2026-10-05T10:00:00Z', { title: 'Newer' });
    await makePost('individual', me, me, 'draft');
    await makePost('individual', me, me, 'published', '2026-10-09T10:00:00Z', { deletedAt: new Date() });
    for (const fan of fans) await prisma.postLike.create({ data: { postId: newer.id, userId: fan } });
    await prisma.postReshare.create({ data: { postId: older.id, userId: fans[0] } });
    await prisma.postComment.create({ data: { postId: newer.id, authorId: fans[0], body: 'Nice' } });
    await prisma.postComment.create({
      data: { postId: newer.id, authorId: fans[1], body: 'gone', deletedAt: new Date() },
    });
    const someoneElse = await makeUser();
    await makePost('individual', someoneElse, someoneElse, 'published', '2026-10-10T10:00:00Z');

    const { body } = await published(await tokenFor(me)).expect(200);

    expect(body.total).toBe(2);
    expect(body.posts.map((p: { id: string }) => p.id)).toEqual([newer.id, older.id]);
    expect(body.posts[0]).toMatchObject({
      title: 'Newer',
      status: 'published',
      postType: 'job_opening',
      publishedAt: '2026-10-05T10:00:00.000Z',
      likes: 2,
      comments: 1,
      reshares: 0,
    });
    expect(body.posts[1]).toMatchObject({ likes: 0, comments: 0, reshares: 1 });
  });

  it('an organisation admin sees the organisation’s posts, not their personal ones', async () => {
    const org = await prisma.organization.create({
      data: { legalName: `Pub Org ${suffix}`, domain: `pub-${suffix}.example`, orgType: 'startup', status: 'approved' },
    });
    const admin = await makeUser('organization');
    await prisma.orgMember.create({ data: { orgId: org.id, userId: admin, role: 'admin', status: 'active' } });
    const orgPost = await makePost('organization', org.id, admin, 'published', '2026-10-02T10:00:00Z');
    await makePost('individual', admin, admin, 'published', '2026-10-03T10:00:00Z');

    const { body } = await published(await tokenFor(admin)).expect(200);

    expect(body).toMatchObject({ total: 1, posts: [{ id: orgPost.id, accountType: 'organization' }] });
  });

  it('pages with limit and offset, and always reports the full total', async () => {
    const me = await makeUser();
    for (let day = 1; day <= 3; day++) {
      await makePost('individual', me, me, 'published', `2026-10-0${day}T10:00:00Z`, { title: `Day ${day}` });
    }
    const token = await tokenFor(me);

    const first = await published(token, '?limit=2').expect(200);
    const second = await published(token, '?limit=2&offset=2').expect(200);

    expect(first.body.total).toBe(3);
    expect(first.body.posts.map((p: { title: string }) => p.title)).toEqual(['Day 3', 'Day 2']);
    expect(second.body.posts.map((p: { title: string }) => p.title)).toEqual(['Day 1']);
  });

  it('nothing published yet is an empty list, not an error', async () => {
    await published(await tokenFor(await makeUser())).expect(200, { posts: [], total: 0 });
  });

  it('is "the published list", never read as a post id', async () => {
    // A route ordering mistake would make this a 400 "uuid is expected".
    await published(await tokenFor(await makeUser())).expect(200);
  });

  it('rejects a limit that is not a number, and needs a session', async () => {
    await published(await tokenFor(await makeUser()), '?limit=abc').expect(400);
    await published(null).expect(401);
  });
});
