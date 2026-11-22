import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { describe, expect, it, beforeAll, afterAll } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import type { OpenSearchClient } from '../../../libs/search/opensearch.client';
import { SearchBackfillService } from './search-backfill.service';

const describeStack = describeWithDatabaseAndRedis('Search backfill against real Postgres');

describeStack('SearchBackfillService integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), PrismaModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('runs backfill selects for every entity against real schema', async () => {
    const bulkOps: unknown[] = [];
    const client = {
      indexPrefix: 'i2hub-test',
      isEnabled: () => true,
      ensureIndex: async () => undefined,
      bulk: async (ops: unknown[]) => { bulkOps.push(...ops); return { indexed: ops.length, deleted: 0, conflicts: 0 }; },
    } as unknown as OpenSearchClient;
    const redis = {
      get: async () => null,
      set: async () => 'OK',
      del: async () => 1,
    };
    const service = new SearchBackfillService(prisma, client, undefined, redis as any);

    const result = await service.run();

    expect(result.skipped).toBe(false);
    expect(typeof result.people).toBe('number');
    expect(typeof result.posts).toBe('number');
    expect(typeof result.organisations).toBe('number');
    expect(typeof result.institutions).toBe('number');
    // If any select referenced a missing column, Prisma would have thrown before this point.
    expect(Array.isArray(bulkOps)).toBe(true);
  });
});
