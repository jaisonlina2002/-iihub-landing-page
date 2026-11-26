import { Injectable, Logger } from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';

export const SEARCH_DLQ_MAX_ATTEMPTS = 5;
export const SEARCH_DLQ_ALERT_THRESHOLD = 10;
const BASE_RETRY_MS = 60_000;
const MAX_RETRY_MS = 30 * 60_000;

export interface SearchDlqEventInput {
  subject: string;
  payload: unknown;
  error: string;
  attempts: number;
}

export interface SearchDlqRecord {
  id: string;
  subject: string;
  payload: unknown;
  error: string;
  attempts: number;
  status: string;
  firstFailedAt: Date;
  lastFailedAt: Date;
  nextRetryAt: Date;
  replayedAt: Date | null;
  lastReplayError: string | null;
}

@Injectable()
export class SearchDlqService {
  private readonly logger = new Logger(SearchDlqService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: SearchMetricsService,
  ) {}

  async enqueue(input: SearchDlqEventInput): Promise<void> {
    const nextRetryAt = new Date(Date.now() + this.backoffMs(input.attempts));
    await this.prisma.searchIndexDlq.create({
      data: {
        subject: input.subject,
        payload: input.payload as Prisma.InputJsonValue,
        error: input.error.slice(0, 2000),
        attempts: input.attempts,
        status: 'pending',
        nextRetryAt,
      },
    });
    this.metrics.recordDlq('queued');
    await this.refreshPendingGauge();
    this.logger.warn(
      `search.dlq.queued subject=${input.subject} attempts=${input.attempts}`,
    );
  }

  async listPending(limit = 50): Promise<SearchDlqRecord[]> {
    const take = Math.min(Math.max(limit, 1), 200);
    return this.prisma.searchIndexDlq.findMany({
      where: { status: 'pending' },
      orderBy: [{ nextRetryAt: 'asc' }, { createdAt: 'asc' }],
      take,
    }) as Promise<SearchDlqRecord[]>;
  }

  async countPending(limit = 501): Promise<number> {
    const take = Math.min(Math.max(limit, 1), 1001);
    const rows = await this.prisma.searchIndexDlq.findMany({
      where: { status: 'pending' },
      select: { id: true },
      take,
    });
    return rows.length;
  }

  async refreshPendingGauge(): Promise<number> {
    const count = await this.countPending(SEARCH_DLQ_ALERT_THRESHOLD + 1);
    this.metrics.setDlqPending(count);
    if (count >= SEARCH_DLQ_ALERT_THRESHOLD) {
      this.logger.warn(`search.dlq.alert pending>=${count} threshold=${SEARCH_DLQ_ALERT_THRESHOLD}`);
    }
    return count;
  }

  async markReplayed(id: string): Promise<void> {
    await this.prisma.searchIndexDlq.update({
      where: { id },
      data: { status: 'replayed', replayedAt: new Date(), lastReplayError: null },
    });
    this.metrics.recordDlq('replayed');
    await this.refreshPendingGauge();
  }

  async markReplayFailed(id: string, error: string, attempts: number): Promise<void> {
    const nextRetryAt = new Date(Date.now() + this.backoffMs(attempts));
    await this.prisma.searchIndexDlq.update({
      where: { id },
      data: {
        status: 'pending',
        attempts,
        error: error.slice(0, 2000),
        lastReplayError: error.slice(0, 2000),
        lastFailedAt: new Date(),
        nextRetryAt,
      },
    });
    this.metrics.recordDlq('failed');
    await this.refreshPendingGauge();
  }

  async replayDue(
    apply: (events: Array<{ subject: string; payload: unknown }>) => Promise<unknown>,
    limit = 20,
  ): Promise<{ replayed: number; failed: number }> {
    const take = Math.min(Math.max(limit, 1), 100);
    const rows = await this.prisma.searchIndexDlq.findMany({
      where: { status: 'pending', nextRetryAt: { lte: new Date() } },
      orderBy: [{ nextRetryAt: 'asc' }, { createdAt: 'asc' }],
      take,
    });
    let replayed = 0;
    let failed = 0;
    for (const row of rows) {
      const payload = row.payload as any;
      const event = payload?.subject && payload?.payload ? { subject: payload.subject, payload: payload.payload } : { subject: row.subject, payload: row.payload };
      try {
        await apply([event]);
        await this.markReplayed(row.id);
        replayed += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await this.markReplayFailed(row.id, message, row.attempts + 1);
        failed += 1;
      }
    }
    return { replayed, failed };
  }

  backoffMs(attempts: number): number {
    const exp = Math.max(0, attempts - 1);
    return Math.min(MAX_RETRY_MS, BASE_RETRY_MS * 2 ** exp);
  }
}