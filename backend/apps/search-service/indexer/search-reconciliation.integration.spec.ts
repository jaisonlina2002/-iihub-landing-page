import 'dotenv/config';

import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import type { OpenSearchClient } from '../../../libs/search/opensearch.client';
import { SearchReconciliationService } from './search-reconciliation.service';

const describeStack = describeWithDatabaseAndRedis('Search reconciliation against real Postgres');

describeStack('SearchReconciliationService integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), PrismaModule],
      providers: [SearchMetricsService],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('runs reconciliation keyset scans against real schema', async () => {
    const bulkOps: unknown[] = [];
    const client = {
      indexPrefix: 'i2hub-test',
      isEnabled: () => true,
      mget: async () => new Map(),
      bulk: async (ops: unknown[]) => { bulkOps.push(...ops); return { indexed: ops.length, deleted: 0, conflicts: 0 }; },
    } as unknown as OpenSearchClient;
    const metrics = app.get(SearchMetricsService);
    const service = new SearchReconciliationService(prisma, client, metrics);

    await service.reconcileAll('test');

    expect(Array.isArray(bulkOps)).toBe(true);
    const text = await metrics.registry.metrics();
    expect(text).toContain('i2hub_search_reconciliation_total');
  });
});