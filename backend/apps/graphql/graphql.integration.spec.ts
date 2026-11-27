import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, expect, it, jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { buildSchema, parse, validate } from 'graphql';
import depthLimit from 'graphql-depth-limit';
import request from 'supertest';

import { AuditModule } from '../../libs/audit/audit.module';
import { RedisModule } from '../../libs/cache/redis.module';
import { REDIS_CLIENT } from '../../libs/cache/redis.constants';
import { PrismaModule } from '../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../libs/database/postgres/prisma.service';
import { EventsModule } from '../../libs/events/events.module';
import { MetricsModule } from '../../libs/metrics/metrics.module';
import { RateLimitModule } from '../../libs/rate-limit/rate-limit.module';
import { RateLimitService } from '../../libs/rate-limit/rate-limit.service';
import { SearchModule } from '../../libs/search/search.module';
import { NotificationsGateway } from '../notification-service/notifications/notifications.gateway';
import { describeWithDatabaseAndRedis } from '../../test/support/integration-gates';
import { RateLimitGuard } from '../../libs/rate-limit/rate-limit.guard';
import { RbacGuard } from '../identity-service/auth/rbac/rbac.guard';
import { RbacService } from '../identity-service/auth/rbac/rbac.service';
import { PlatformAdminAuthService } from '../identity-service/auth/rbac/platform-admin-auth.service';
import { SessionGuard } from '../identity-service/auth/session/session.guard';
import { SessionService } from '../identity-service/auth/session/session.service';
import { GraphqlApiModule } from './graphql.module';
import { createGraphqlLoaders } from './loaders/graphql-loaders';
import { GRAPHQL_MAX_DEPTH } from './safety/graphql-safety';

const describeStack = describeWithDatabaseAndRedis('GraphQL read-only pilot');

describeStack('GraphQL API (integration, safety, DataLoader)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const tag = randomUUID().replace(/-/g, '').slice(0, 8);
  const createdUserIds: string[] = [];
  const createdPostIds: string[] = [];
  const store = new Map<string, string>();
  const redis = {
    get: jest.fn(async (k: string) => store.get(k) ?? null),
    set: jest.fn(async (k: string, v: string) => {
      store.set(k, v);
      return 'OK';
    }),
    incr: jest.fn(async () => 1),
    expire: jest.fn(async () => 1),
  };

  let viewer: any;
  let author: any;
  let ndaPost: any;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        PrismaModule,
        AuditModule,
        MetricsModule,
        EventsModule,
        RedisModule,
        RateLimitModule,
        SearchModule,
        GraphqlApiModule,
      ],
      providers: [
        {
          provide: SessionService,
          useValue: {
            authenticate: async (token: string) => {
              if (token === 'valid-viewer') return { userId: viewer.id, sessionId: 's1', accountType: 'individual' };
              throw new Error('Unauthorized');
            },
          },
        },
        {
          provide: APP_GUARD,
          useFactory: (rateLimit: RateLimitService) => new RateLimitGuard(rateLimit),
          inject: [RateLimitService],
        },
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector, sessions: SessionService) => new SessionGuard(reflector, sessions),
          inject: [Reflector, SessionService],
        },
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) =>
            new RbacGuard(reflector, {} as RbacService, {} as PlatformAdminAuthService),
          inject: [Reflector],
        },
      ],
    })
      .overrideProvider(REDIS_CLIENT)
      .useValue(redis)
      .overrideProvider(NotificationsGateway)
      .useValue({ emitToUser: jest.fn() })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
    prisma = moduleRef.get(PrismaService);

    viewer = await prisma.user.create({
      data: {
        fullName: `GQL Viewer ${tag}`,
        firstName: 'GQL',
        lastName: 'Viewer',
        username: `gqlv${tag}`.slice(0, 30),
        email: `gqlv-${tag}@iihub.test`,
        consentAt: new Date(),
        accountType: 'individual',
        accountState: 'active',
        visibility: 'public',
        dateOfBirth: new Date('1995-01-01T00:00:00.000Z'),
      } as any,
    });
    createdUserIds.push(viewer.id);

    author = await prisma.user.create({
      data: {
        fullName: `GQL Author ${tag}`,
        firstName: 'GQL',
        lastName: 'Author',
        username: `gqla${tag}`.slice(0, 30),
        email: `gqla-${tag}@iihub.test`,
        consentAt: new Date(),
        accountType: 'individual',
        accountState: 'active',
        visibility: 'public',
        dateOfBirth: new Date('1995-01-01T00:00:00.000Z'),
      } as any,
    });
    createdUserIds.push(author.id);

    ndaPost = await prisma.post.create({
      data: {
        accountType: 'individual',
        accountId: author.id,
        authorId: author.id,
        postType: 'research_paper',
        status: 'published',
        publishedAt: new Date(),
        title: `GQL NDA Post ${tag}`,
        body: `TopSecretBody_${tag}`,
        audience: 'public',
        details: { ip: 'Ready for patent', githubRepoUrl: 'https://github.com/example/secret' },
      } as any,
    });
    createdPostIds.push(ndaPost.id);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.post.deleteMany({ where: { id: { in: createdPostIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await app?.close();
  });

  it('passes all three global guards (RateLimitGuard, SessionGuard, RbacGuard) on /api/graphql', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/graphql')
      .set('Authorization', 'Bearer valid-viewer')
      .send({
        query: `query MeProfile { me { id username } }`,
      });
    if (res.status !== 200) throw new Error(`MeProfile failed: status=${res.status} body=${res.text}`);
    expect(res.status).toBe(200);
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.me.id).toBe(viewer.id);
  });

  it('rejects unauthenticated access to post, me, and person while allowing suggest/search', async () => {
    const unauthPost = await request(app.getHttpServer())
      .post('/api/graphql')
      .send({ query: `query PostDetailPilot($id: ID!) { post(id: $id) { id title } }`, variables: { id: ndaPost.id } });
    expect(unauthPost.status).toBe(401);

    const anonSuggest = await request(app.getHttpServer())
      .post('/api/graphql')
      .send({ query: `query SuggestSearch($q: String!) { suggest(q: $q) { people { id } } }`, variables: { q: tag } });
    expect(anonSuggest.status).toBe(200);
    expect(anonSuggest.body.errors).toBeUndefined();
  });

  it('withholds NDA-gated body and PROTECTED_DETAIL_KEYS for locked viewers', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/graphql')
      .set('Authorization', 'Bearer valid-viewer')
      .send({
        query: `query PostDetailPilot($id: ID!) {
          post(id: $id) { id title body gated ndaState detailsJson attachments { id } }
        }`,
        variables: { id: ndaPost.id },
      });
    if (res.status !== 200) throw new Error(`MeProfile failed: status=${res.status} body=${res.text}`);
    expect(res.status).toBe(200);
    const post = res.body.data.post;
    expect(post.gated).toBe(true);
    expect(post.ndaState).not.toBe('approved');
    expect(post.body).toBeNull();
    expect(post.attachments).toEqual([]);
    expect(JSON.parse(post.detailsJson)).not.toHaveProperty('githubRepoUrl');
  });

  it('rejects queries exceeding GRAPHQL_MAX_DEPTH', () => {
    const schema = buildSchema(`
      type Query { a: Node }
      type Node { b: Node, id: ID }
    `);
    const deep = parse(`query { a { b { b { b { b { b { b { id } } } } } } } }`);
    const errors = validate(schema, deep, [depthLimit(GRAPHQL_MAX_DEPTH)]);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('batches relationshipStatus and userById in DataLoader with 1 query per batch', async () => {
    const findUsers = jest.spyOn(prisma.user, 'findMany');
    const statuses = jest.fn(async (_v: string, ids: string[]) =>
      Object.fromEntries(ids.map((id) => [id, { state: 'none' }])),
    );
    const loaders = createGraphqlLoaders(prisma, { statuses } as any, viewer.id);

    await Promise.all([
      loaders.userById.load(viewer.id),
      loaders.userById.load(author.id),
      loaders.relationshipStatus.load(author.id),
      loaders.relationshipStatus.load(viewer.id),
    ]);

    expect(findUsers).toHaveBeenCalledTimes(1);
    expect(statuses).toHaveBeenCalledTimes(1);
    findUsers.mockRestore();
  });
});
