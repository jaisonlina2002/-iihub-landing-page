import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, expect, it, jest } from '@jest/globals';
import { ExecutionContext } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { buildSchema, parse, validate } from 'graphql';
import depthLimit from 'graphql-depth-limit';
import { of, lastValueFrom } from 'rxjs';

import { AuditModule } from '../../libs/audit/audit.module';
import { REDIS_CLIENT } from '../../libs/cache/redis.constants';
import { RedisModule } from '../../libs/cache/redis.module';
import { PrismaModule } from '../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../libs/database/postgres/prisma.service';
import { EventsModule } from '../../libs/events/events.module';
import { MetricsModule } from '../../libs/metrics/metrics.module';
import { RateLimitGuard } from '../../libs/rate-limit/rate-limit.guard';
import { RateLimitModule } from '../../libs/rate-limit/rate-limit.module';
import { RateLimitService } from '../../libs/rate-limit/rate-limit.service';
import { SearchModule } from '../../libs/search/search.module';
import { describeWithDatabaseAndRedis } from '../../test/support/integration-gates';
import { PostsModule } from '../feed-service/posts/posts.module';
import { PlatformAdminAuthService } from '../identity-service/auth/rbac/platform-admin-auth.service';
import { RbacGuard } from '../identity-service/auth/rbac/rbac.guard';
import { RbacService } from '../identity-service/auth/rbac/rbac.service';
import { SessionGuard } from '../identity-service/auth/session/session.guard';
import { SessionService } from '../identity-service/auth/session/session.service';
import { SignMediaUrlsInterceptor } from '../media-service/media-store/sign-media-urls.interceptor';
import { NotificationsGateway } from '../notification-service/notifications/notifications.gateway';
import { PeopleModule } from '../profile-service/people/people.module';
import { RelationshipsModule } from '../relationship-service/relationships/relationships.module';
import { RelationshipsService } from '../relationship-service/relationships/relationships.service';
import { createGraphqlLoaders } from './loaders/graphql-loaders';
import { PersonResolver } from './resolvers/person.resolver';
import { PostResolver } from './resolvers/post.resolver';
import { SearchResolver } from './resolvers/search.resolver';
import { GRAPHQL_MAX_DEPTH, GraphqlRateLimitService } from './safety/graphql-safety';

const describeStack = describeWithDatabaseAndRedis('GraphQL read-only pilot');

function makeGqlContext(
  handler: (...args: any[]) => unknown,
  klass: new (...args: any[]) => unknown,
  req: Record<string, unknown>,
  res?: Record<string, unknown>,
): ExecutionContext {
  return {
    getType: () => 'graphql',
    getHandler: () => handler,
    getClass: () => klass,
    getArgs: () => [null, {}, { req, res }, {}],
    getArgByIndex: (i: number) => [null, {}, { req, res }, {}][i],
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ExecutionContext;
}

describeStack('GraphQL API (integration, safety, DataLoader)', () => {
  let prisma: PrismaService;
  let searchResolver: SearchResolver;
  let postResolver: PostResolver;
  let personResolver: PersonResolver;
  let relationships: RelationshipsService;
  let rateLimitGuard: RateLimitGuard;
  let sessionGuard: SessionGuard;
  let rbacGuard: RbacGuard;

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
    ttl: jest.fn(async () => 60),
    del: jest.fn(async () => 1),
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
        PostsModule,
        PeopleModule,
        RelationshipsModule,
      ],
      providers: [GraphqlRateLimitService, SearchResolver, PostResolver, PersonResolver],
    })
      .overrideProvider(REDIS_CLIENT)
      .useValue(redis)
      .overrideProvider(NotificationsGateway)
      .useValue({ emitToUser: jest.fn() })
      .compile();

    prisma = moduleRef.get(PrismaService);
    searchResolver = moduleRef.get(SearchResolver);
    postResolver = moduleRef.get(PostResolver);
    personResolver = moduleRef.get(PersonResolver);
    relationships = moduleRef.get(RelationshipsService);

    const reflector = moduleRef.get(Reflector);
    const sessions = {
      authenticate: async (token: string) => {
        if (token === 'valid-viewer') return { userId: viewer.id, sessionId: 's1', accountType: 'individual' };
        throw new Error('Unauthorized');
      },
    } as unknown as SessionService;

    rateLimitGuard = new RateLimitGuard(moduleRef.get(RateLimitService));
    sessionGuard = new SessionGuard(reflector, sessions);
    rbacGuard = new RbacGuard(reflector, {} as RbacService, {} as PlatformAdminAuthService);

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
  });

  it('passes all three global guards (RateLimitGuard, SessionGuard, RbacGuard) on GraphQL context', async () => {
    const req: Record<string, any> = {
      ip: '127.0.0.1',
      headers: { authorization: 'Bearer valid-viewer' },
    };
    const ctx = makeGqlContext(PersonResolver.prototype.me, PersonResolver, req);

    expect(await rateLimitGuard.canActivate(ctx)).toBe(true);
    expect(await sessionGuard.canActivate(ctx)).toBe(true);
    expect(await rbacGuard.canActivate(ctx)).toBe(true);

    const me = await personResolver.me(req.auth, { req: req as any });
    expect(me.id).toBe(viewer.id);
  });

  it('rejects unauthenticated access to post while allowing @OptionalAuth suggest', async () => {
    const unauthReq: Record<string, any> = { ip: '127.0.0.1', headers: {} };
    const postCtx = makeGqlContext(PostResolver.prototype.post, PostResolver, unauthReq);
    await expect(sessionGuard.canActivate(postCtx)).rejects.toThrow();

    const suggestCtx = makeGqlContext(SearchResolver.prototype.suggest, SearchResolver, unauthReq);
    expect(await sessionGuard.canActivate(suggestCtx)).toBe(true);
    const res = await searchResolver.suggest(null, tag, { req: unauthReq as any });
    expect(res).toHaveProperty('people');
  });

  it('withholds NDA-gated body and PROTECTED_DETAIL_KEYS for locked viewers and signs URLs via SignMediaUrlsInterceptor', async () => {
    const req: Record<string, any> = { ip: '127.0.0.1', auth: { userId: viewer.id } };
    const loaders = createGraphqlLoaders(prisma, relationships, viewer.id);
    const post = await postResolver.post({ userId: viewer.id, sessionId: 's1', accountType: 'individual' } as any, ndaPost.id, {
      req: req as any,
      loaders,
    });

    expect(post.gated).toBe(true);
    expect(post.ndaState).not.toBe('approved');
    expect(post.body).toBeNull();
    expect(post.attachments).toEqual([]);
    expect(JSON.parse(post.detailsJson)).not.toHaveProperty('githubRepoUrl');

    const interceptor = new SignMediaUrlsInterceptor({
      sign: (v: string) => (v.startsWith('/media/') ? `${v}?sig=signed` : v),
    } as any);
    const signed = (await lastValueFrom(
      interceptor.intercept({} as ExecutionContext, {
        handle: () => of({ ...post, author: { ...post.author, avatarUrl: '/media/a.png' } }),
      }),
    )) as typeof post;
    expect(signed.author.avatarUrl).toBe('/media/a.png?sig=signed');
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
