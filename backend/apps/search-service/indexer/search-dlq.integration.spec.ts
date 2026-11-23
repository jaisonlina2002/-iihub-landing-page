import 'dotenv/config';

import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import { SearchDlqService } from './search-dlq.service';

const describeStack = describeWithDatabaseAndRedis('Search DLQ against real Postgres');

describeStack('SearchDlqService integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let metrics: SearchMetricsService;
  let service: SearchDlqService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), PrismaModule],
      providers: [SearchMetricsService, SearchDlqService],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    metrics = app.get(SearchMetricsService);
    service = app.get(SearchDlqService);
  });

  afterAll(async () => {
    await prisma?.searchIndexDlq.deleteMany({ where: { subject: { startsWith: 'i2hub.test.dlq.' } } });
    await app?.close();
  });

  it('enqueues, lists, replays, and marks DLQ rows', async () => {
    await service.enqueue({
      subject: 'i2hub.test.dlq.user.updated.v1',
      payload: { subject: 'i2hub.test.dlq.user.updated.v1', payload: { userId: '00000000-0000-4000-8000-000000000001' } },
      error: 'engine down',
      attempts: 5,
    });

    await prisma.searchIndexDlq.updateMany({
      where: { subject: 'i2hub.test.dlq.user.updated.v1' },
      data: { nextRetryAt: new Date(Date.now() - 1000) },
    });

    const pending = await service.listPending(10);
    expect(pending.some((r) => r.subject === 'i2hub.test.dlq.user.updated.v1')).toBe(true);

    const result = await service.replayDue(async () => ({ indexed: 1 }), 10);
    expect(result.replayed).toBeGreaterThanOrEqual(1);

    const metricsText = await metrics.registry.metrics();
    expect(metricsText).toContain('i2hub_search_dlq_events_total');
  });
});