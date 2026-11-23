// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { AuditModule } from '../../../libs/audit/audit.module';
import { AuthModule } from '../../identity-service/auth/auth.module';
import { SessionService } from '../../identity-service/auth/session/session.service';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { OTP_PROVIDER } from '../../identity-service/otp/otp.constants';
import type { OtpProvider } from '../../identity-service/otp/otp-provider.interface';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { RedisModule } from '../../../libs/cache/redis.module';
import { PostsModule } from './posts.module';

const describeStack = describeWithDatabaseAndRedis('Page posts');

const noOpOtp: OtpProvider = {
  name: 'noop-otp',
  sendEmail: jest.fn(async () => undefined),
  sendSms: jest.fn(async () => undefined),
};

/**
 * GET /api/feed/page/:kind/:slug over HTTP with real rows: an organisation's
 * page lists its own published posts (newest first, keyset-paged), its
 * Openings keep only posts people can apply to, and nothing of another
 * account, a draft, a deleted post or an unapproved page ever shows.
 */
describeStack('Page posts (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  let counter = 0;

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'page-posts-secret';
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
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
  }, 60000);

  afterAll(async () => {
    await app.close();
  });

  const makeUser = async (accountType = 'individual') => {
    const tag = `${++counter}`;
    return (
      await prisma.user.create({
        data: {
          fullName: `Page ${tag}`,
          firstName: 'Page',
          username: `pg${tag}${suffix}`,
          email: `pg-${tag}-${suffix}@iihub.test`,
          consentAt: new Date(),
          accountType,
          accountState: 'active',
          emailVerified: true,
        },
      })
    ).id;
  };

  const makeOrg = async (status = 'approved') => {
    const slug = `pg-org-${++counter}-${suffix}`;
    const org = await prisma.organization.create({
      data: { legalName: `Page Org ${counter}`, domain: `${slug}.example`, orgType: 'startup', status, slug },
    });
    const admin = await makeUser('organization');
    await prisma.orgMember.create({ data: { orgId: org.id, userId: admin, role: 'admin', status: 'active' } });
    return { id: org.id, slug, admin };
  };

  const post = (accountId: string, authorId: string, postType: string, minutesAgo: number, extra: Record<string, unknown> = {}) =>
    prisma.post.create({
      data: {
        accountType: 'organization',
        accountId,
        authorId,
        postType,
        status: 'published',
        title: `${postType} ${minutesAgo}`,
        body: 'Body',
        publishedAt: new Date(Date.now() - minutesAgo * 60_000),
        ...extra,
      },
    });

  const token = async (userId: string) => (await sessions.createSession(userId)).accessToken;
  const get = (t: string | null, path: string) => {
    const req = request(app.getHttpServer()).get(path);
    return t ? req.set('Authorization', `Bearer ${t}`) : req;
  };

  it("lists a page's published posts, newest first, keyset-paged, to any signed-in reader", async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const a = await post(org.id, org.admin, 'hackathon', 30);
    const b = await post(org.id, org.admin, 'job_opening', 20);
    const c = await post(org.id, org.admin, 'research_paper', 10);
    await post(org.id, org.admin, 'job_opening', 5, { status: 'draft', publishedAt: null });
    await post(org.id, org.admin, 'job_opening', 4, { deletedAt: new Date() });
    await post(other.id, other.admin, 'job_opening', 1);
    const reader = await token(await makeUser());

    const first = await get(reader, `/api/feed/page/organization/${org.slug}?limit=2`).expect(200);
    expect(first.body.posts.map((p: { id: string }) => p.id)).toEqual([c.id, b.id]);
    expect(first.body.nextCursor).toEqual(expect.any(String));

    const second = await get(reader, `/api/feed/page/organization/${org.slug}?limit=2&cursor=${first.body.nextCursor}`).expect(200);
    expect(second.body.posts.map((p: { id: string }) => p.id)).toEqual([a.id]);
    expect(second.body.nextCursor).toBeNull();
  });

  it('keeps only posts people can apply to for Openings', async () => {
    const org = await makeOrg();
    await post(org.id, org.admin, 'hackathon', 30);
    const job = await post(org.id, org.admin, 'job_opening', 20);
    const intern = await post(org.id, org.admin, 'internship_opening', 10);
    const reader = await token(await makeUser());

    const res = await get(reader, `/api/feed/page/organization/${org.slug}?openings=true`).expect(200);
    expect(res.body.posts.map((p: { id: string }) => p.id)).toEqual([intern.id, job.id]);
  });

  it('answers 404 for an unknown or unapproved page, 400 for bad paging, 401 signed out', async () => {
    const pending = await makeOrg('pending_approval');
    const reader = await token(await makeUser());
    await get(reader, `/api/feed/page/organization/${pending.slug}`).expect(404);
    await get(reader, '/api/feed/page/organization/no-such-page').expect(404);
    await get(reader, `/api/feed/page/individual/${pending.slug}`).expect(404);
    await get(reader, `/api/feed/page/organization/${pending.slug}?limit=500`).expect(400);
    await get(reader, `/api/feed/page/organization/${pending.slug}?openings=yes`).expect(400);
    await get(null, `/api/feed/page/organization/${pending.slug}`).expect(401);
  });
});
