import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from '@jest/globals';

import { PERSISTED_QUERY_BY_HASH, sha256Query } from './persisted-queries';

describe('GraphQL persisted queries', () => {
  it('matches the sha256 of POST_DETAIL_PILOT_QUERY in frontend/shared/api/graphql-types.ts', () => {
    const sharedPath = resolve(process.cwd(), '../frontend/shared/api/graphql-types.ts');
    const source = readFileSync(sharedPath, 'utf8');
    const match = source.match(/export const POST_DETAIL_PILOT_QUERY = `([\s\S]*?)`;/);
    expect(match).not.toBeNull();
    const hash = sha256Query(match![1]!);
    expect(PERSISTED_QUERY_BY_HASH.has(hash)).toBe(true);
  });
});
