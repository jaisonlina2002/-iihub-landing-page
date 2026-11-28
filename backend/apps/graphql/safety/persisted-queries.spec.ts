import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';

import { createGraphqlSafetyPlugin } from './graphql-safety';
import { PERSISTED_QUERY_BY_HASH, sha256Query } from './persisted-queries';
import { PersistedQueryMiddleware } from './persisted-query.middleware';

describe('GraphQL persisted queries', () => {
  it('matches the sha256 of POST_DETAIL_PILOT_QUERY in frontend/shared/api/graphql-types.ts', () => {
    const sharedPath = resolve(process.cwd(), '../frontend/shared/api/graphql-types.ts');
    const source = readFileSync(sharedPath, 'utf8');
    const match = source.match(/export const POST_DETAIL_PILOT_QUERY = `([\s\S]*?)`;/);
    expect(match).not.toBeNull();
    const hash = sha256Query(match![1]!);
    expect(PERSISTED_QUERY_BY_HASH.has(hash)).toBe(true);
  });

  it('rejects GET requests in PersistedQueryMiddleware when persisted-only mode is enabled', () => {
    const prev = process.env.GRAPHQL_PERSISTED_ONLY;
    process.env.GRAPHQL_PERSISTED_ONLY = 'true';
    try {
      const middleware = new PersistedQueryMiddleware();
      const status = jest.fn().mockReturnThis();
      const json = jest.fn();
      const next = jest.fn();
      middleware.use(
        { method: 'GET' } as never,
        { status, json } as never,
        next,
      );
      expect(status).toHaveBeenCalledWith(405);
      expect(next).not.toHaveBeenCalled();
    } finally {
      if (prev === undefined) delete process.env.GRAPHQL_PERSISTED_ONLY;
      else process.env.GRAPHQL_PERSISTED_ONLY = prev;
    }
  });

  it('enforces persisted queries inside createGraphqlSafetyPlugin.requestDidStart', async () => {
    const prev = process.env.GRAPHQL_PERSISTED_ONLY;
    process.env.GRAPHQL_PERSISTED_ONLY = 'true';
    try {
      const plugin = createGraphqlSafetyPlugin(new Logger('Test'));
      await expect(
        plugin.requestDidStart!({
          request: { query: '{ __typename }' },
        } as never),
      ).rejects.toThrow('Persisted query hash not recognized.');
    } finally {
      if (prev === undefined) delete process.env.GRAPHQL_PERSISTED_ONLY;
      else process.env.GRAPHQL_PERSISTED_ONLY = prev;
    }
  });
});
