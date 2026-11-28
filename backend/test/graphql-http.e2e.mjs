import assert from 'node:assert/strict';

import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';

import { AuditModule } from '../dist/libs/audit/audit.module.js';
import { REDIS_CLIENT } from '../dist/libs/cache/redis.constants.js';
import { RedisModule } from '../dist/libs/cache/redis.module.js';
import { PrismaModule } from '../dist/libs/database/postgres/prisma.module.js';
import { PrismaService } from '../dist/libs/database/postgres/prisma.service.js';
import { EventsModule } from '../dist/libs/events/events.module.js';
import { MetricsModule } from '../dist/libs/metrics/metrics.module.js';
import { RateLimitGuard } from '../dist/libs/rate-limit/rate-limit.guard.js';
import { RateLimitModule } from '../dist/libs/rate-limit/rate-limit.module.js';
import { RateLimitService } from '../dist/libs/rate-limit/rate-limit.service.js';
import { GraphqlApiModule } from '../dist/apps/graphql/graphql.module.js';
import { RbacGuard } from '../dist/apps/identity-service/auth/rbac/rbac.guard.js';
import { SessionGuard } from '../dist/apps/identity-service/auth/session/session.guard.js';
import { SessionService } from '../dist/apps/identity-service/auth/session/session.service.js';
import { NotificationsGateway } from '../dist/apps/notification-service/notifications/notifications.gateway.js';
import { PERSISTED_QUERIES, sha256Query } from '../dist/apps/graphql/safety/persisted-queries.js';

process.env.GRAPHQL_PERSISTED_ONLY = 'true';
process.env.JWT_SECRET ??= 'ci-only-jwt-secret-not-used-in-any-real-environment';
delete process.env.GRAPHQL_MAX_COMPLEXITY;

const redisStore = new Map();
const mockRedis = {
  get: async (k) => redisStore.get(k) ?? null,
  set: async (k, v) => {
    redisStore.set(k, v);
    return 'OK';
  },
  incr: async () => 1,
  expire: async () => 1,
  ttl: async () => 60,
  del: async () => 1,
};

let viewerId = '00000000-0000-4000-8000-000000000001';
const mockSessions = {
  authenticate: async (token) => {
    if (token === 'e2e-viewer') return { userId: viewerId, sessionId: 's1', accountType: 'individual' };
    throw new Error('Unauthorized');
  },
};

const moduleRef = await Test.createTestingModule({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuditModule,
    MetricsModule,
    EventsModule,
    RedisModule,
    RateLimitModule,
    GraphqlApiModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useFactory: (rateLimit) => new RateLimitGuard(rateLimit),
      inject: [RateLimitService],
    },
    {
      provide: APP_GUARD,
      useFactory: (reflector) => new SessionGuard(reflector, mockSessions),
      inject: [Reflector],
    },
    {
      provide: APP_GUARD,
      useFactory: (reflector) => new RbacGuard(reflector, {}, {}),
      inject: [Reflector],
    },
  ],
})
  .overrideProvider(SessionService)
  .useValue(mockSessions)
  .overrideProvider(REDIS_CLIENT)
  .useValue(mockRedis)
  .overrideProvider(NotificationsGateway)
  .useValue({ emitToUser: () => {} })
  .compile();

const app = moduleRef.createNestApplication();
await app.init();
await app.listen(0, '127.0.0.1');
const url = `${await app.getUrl()}/api/graphql`;

try {
  // 1. Approved query gives 200
  const anonSuggest = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      operationName: 'SuggestSearch',
      query: PERSISTED_QUERIES.SuggestSearch,
      variables: { q: 'person' },
    }),
  });
  assert.equal(anonSuggest.status, 200);
  const suggestBody = await anonSuggest.json();
  assert.equal(suggestBody.errors, undefined);
  assert.ok(Array.isArray(suggestBody.data?.suggest?.people));

  // Missing required variables are client errors, not internal server errors.
  const missingSearchKind = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      operationName: 'SearchCatalog',
      query: PERSISTED_QUERIES.SearchCatalog,
      variables: { q: 'person' },
    }),
  });
  assert.equal(missingSearchKind.status, 400);
  const missingSearchKindBody = await missingSearchKind.json();
  assert.equal(missingSearchKindBody.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT');

  // 2. Unknown query returns 400 PERSISTED_QUERY_NOT_FOUND
  const blocked = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: '{ __schema { types { name } } }' }),
  });
  assert.equal(blocked.status, 400);
  const blockedBody = await blocked.json();
  assert.equal(blockedBody.errors?.[0]?.extensions?.code, 'PERSISTED_QUERY_NOT_FOUND');

  // 3. Mismatched hash returns 400 PERSISTED_QUERY_NOT_SUPPORTED
  const mismatch = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      extensions: { persistedQuery: { version: 1, sha256Hash: sha256Query(PERSISTED_QUERIES.MeProfile) } },
      query: PERSISTED_QUERIES.SuggestSearch,
    }),
  });
  assert.equal(mismatch.status, 400);
  const mismatchBody = await mismatch.json();
  assert.equal(mismatchBody.errors?.[0]?.extensions?.code, 'PERSISTED_QUERY_NOT_SUPPORTED');

  // 4. Too-complex query returns 400 QUERY_TOO_COMPLEX
  process.env.GRAPHQL_MAX_COMPLEXITY = '1';
  const tooComplex = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      operationName: 'SuggestSearch',
      query: PERSISTED_QUERIES.SuggestSearch,
      variables: { q: 'person' },
    }),
  });
  assert.equal(tooComplex.status, 400);
  const tooComplexBody = await tooComplex.json();
  assert.equal(tooComplexBody.errors?.[0]?.extensions?.code, 'QUERY_TOO_COMPLEX');
  delete process.env.GRAPHQL_MAX_COMPLEXITY;

  // 5. Unauthenticated protected operation (MeProfile) is rejected by SessionGuard
  const unauthMe = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      operationName: 'MeProfile',
      query: PERSISTED_QUERIES.MeProfile,
    }),
  });
  const unauthBody = await unauthMe.json();
  assert.ok(unauthMe.status === 401 || (Array.isArray(unauthBody.errors) && unauthBody.errors.length > 0));

  // 6. Authenticated MeProfile passes RateLimitGuard, SessionGuard, and RbacGuard
  const prisma = moduleRef.get(PrismaService);
  const user = await prisma.user.findFirst({
    where: { deletedAt: null, accountType: 'individual', accountState: 'active' },
    select: { id: true },
  });
  if (user) {
    viewerId = user.id;
    const authMe = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer e2e-viewer' },
      body: JSON.stringify({
        operationName: 'MeProfile',
        query: PERSISTED_QUERIES.MeProfile,
      }),
    });
    assert.equal(authMe.status, 200);
    const authBody = await authMe.json();
    assert.equal(authBody.errors, undefined);
    assert.equal(authBody.data?.me?.id, user.id);
  }

  console.log('graphql-http.e2e.mjs: ALL PASSED');
} finally {
  await app.close();
}
