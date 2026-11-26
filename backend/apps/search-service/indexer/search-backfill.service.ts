import { Inject, Injectable, Logger, OnApplicationBootstrap, Optional } from '@nestjs/common';
import type Redis from 'ioredis';

import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { runsBackgroundWork } from '../../../libs/common/app-role';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import { OpenSearchClient, OpenSearchUnavailableError, type OpenSearchBulkOperation } from '../../../libs/search/opensearch.client';
import {
  buildInstitutionDocument,
  buildOrganisationDocument,
  buildPersonDocument,
  buildPostDocument,
  type SearchDocument,
} from '../index/search-documents';
import { SEARCH_INDEX_DEFINITIONS, SEARCH_INDEX_KINDS, SEARCH_INDEX_VERSION, searchAlias, searchIndexName } from '../index/search-indices';

export const SEARCH_BACKFILL_BATCH = 200;
const BACKFILL_LOCK_KEY = 72101122; // fixed advisory lock key
const DEFAULT_BATCH_DELAY_MS = 150;
const DEFAULT_LOG_EVERY = 10;

type BackfillEntity = 'people' | 'posts' | 'organisations' | 'institutions';

export interface SearchBackfillResult {
  people: number;
  posts: number;
  organisations: number;
  institutions: number;
  skipped: boolean;
}

export function searchBackfillEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!runsBackgroundWork()) return false;
  if (env.NODE_ENV === 'test') return false;
  return (env.SEARCH_BACKFILL ?? '').trim().toLowerCase() === 'on';
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Initial backfill: keyset-walks PostgreSQL and bulk-writes current snapshots
 * through the same document builders the indexer uses. Idempotent because
 * writes use external_gte versioning by searchVersion.
 *
 * Safe at launch scale: runs once per index version, one runner at a time
 * (Postgres advisory lock), resumes from per-entity cursors, and pauses between
 * batches so live traffic and the outbox indexer go first.
 */
@Injectable()
export class SearchBackfillService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SearchBackfillService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: OpenSearchClient,
    @Optional() private readonly metrics?: SearchMetricsService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  onApplicationBootstrap(): void {
    if (!searchBackfillEnabled()) return;
    if (!this.client.isEnabled()) {
      this.logger.warn('search.backfill.off OpenSearch is not configured.');
      return;
    }
    void this.runWithRetry();
  }

  private async runWithRetry(): Promise<void> {
    let waitMs = 2_000;
    for (;;) {
      try {
        await this.run();
        return;
      } catch (error) {
        if (error instanceof OpenSearchUnavailableError) {
          this.logger.warn(`search.backfill.retry waitMs=${waitMs} reason=${error.message.slice(0, 200)}`);
          await delay(waitMs);
          waitMs = Math.min(waitMs * 2, 60_000);
          continue;
        }
        this.logger.error(`search.backfill.failed ${error instanceof Error ? error.message.slice(0, 200) : 'unknown'}`);
        return;
      }
    }
  }

  async run(): Promise<SearchBackfillResult> {
    const empty: SearchBackfillResult = { people: 0, posts: 0, organisations: 0, institutions: 0, skipped: true };
    if (await this.isDone()) {
      this.logger.log(`search.backfill.skip version=v${SEARCH_INDEX_VERSION}`);
      return empty;
    }

    const locked = await this.tryLock();
    if (!locked) {
      this.logger.log('search.backfill.skip reason=lock-held');
      return empty;
    }
    try {
      if (await this.isDone()) {
        this.logger.log(`search.backfill.skip version=v${SEARCH_INDEX_VERSION}`);
        return empty;
      }
      await this.ensureIndices();
      const result: SearchBackfillResult = {
        people: await this.backfillPeople(),
        posts: await this.backfillPosts(),
        organisations: await this.backfillOrganisations(),
        institutions: await this.backfillInstitutions(),
        skipped: false,
      };
      await this.markDone();
      this.logger.log(`search.backfill.done ${JSON.stringify(result)}`);
      return result;
    } finally {
      await this.unlock();
    }
  }

  private batchDelayMs(): number {
    const n = Number(process.env.SEARCH_BACKFILL_BATCH_DELAY_MS ?? DEFAULT_BATCH_DELAY_MS);
    return Number.isFinite(n) && n >= 0 ? n : DEFAULT_BATCH_DELAY_MS;
  }

  private logEvery(): number {
    const n = Number(process.env.SEARCH_BACKFILL_LOG_EVERY ?? DEFAULT_LOG_EVERY);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_LOG_EVERY;
  }

  private doneKey(): string {
    return `search:backfill:done:v${SEARCH_INDEX_VERSION}`;
  }

  private cursorKey(entity: BackfillEntity): string {
    return `search:backfill:cursor:v${SEARCH_INDEX_VERSION}:${entity}`;
  }

  private async isDone(): Promise<boolean> {
    if (!this.redis) return false;
    try { return (await this.redis.get(this.doneKey())) === '1'; } catch { return false; }
  }

  private async markDone(): Promise<void> {
    if (!this.redis) return;
    try { await this.redis.set(this.doneKey(), '1'); } catch (e) { this.logger.warn(`search.backfill.marker.failed ${(e as Error).message}`); }
  }

  private async getCursor(entity: BackfillEntity): Promise<string | null> {
    if (!this.redis) return null;
    try { return await this.redis.get(this.cursorKey(entity)); } catch { return null; }
  }

  private async setCursor(entity: BackfillEntity, cursor: string): Promise<void> {
    if (!this.redis) return;
    try { await this.redis.set(this.cursorKey(entity), cursor); } catch { /* resume may restart entity */ }
  }

  private async clearCursor(entity: BackfillEntity): Promise<void> {
    if (!this.redis) return;
    try { await this.redis.del(this.cursorKey(entity)); } catch { /* harmless */ }
  }

  private async tryLock(): Promise<boolean> {
    try {
      const rows = await this.prisma.$queryRaw<Array<{ pg_try_advisory_lock: boolean }>>`
        SELECT pg_try_advisory_lock(${BACKFILL_LOCK_KEY})`;
      return rows[0]?.pg_try_advisory_lock === true;
    } catch (e) {
      this.logger.warn(`search.backfill.lock.failed ${(e as Error).message}`);
      return false;
    }
  }

  private async unlock(): Promise<void> {
    try { await this.prisma.$queryRaw`SELECT pg_advisory_unlock(${BACKFILL_LOCK_KEY})`; } catch { /* best effort */ }
  }

  private async ensureIndices(): Promise<void> {
    for (const kind of SEARCH_INDEX_KINDS) {
      const index = searchIndexName(kind, this.client.indexPrefix);
      await this.client.ensureIndex(index, SEARCH_INDEX_DEFINITIONS[kind]);
      await this.client.ensureAlias(searchAlias(kind, this.client.indexPrefix), index);
    }
  }

  private async afterBatch(entity: BackfillEntity, batch: number, rowsDone: number, cursor: string): Promise<void> {
    await this.setCursor(entity, cursor);
    if (batch % this.logEvery() === 0) {
      this.logger.log(`search.backfill.progress entity=${entity} rows=${rowsDone} batch=${batch}`);
    }
    const pause = this.batchDelayMs();
    if (pause > 0) await delay(pause);
  }

  private async backfillPeople(): Promise<number> {
    let count = 0;
    let batch = 0;
    let cursor = await this.getCursor('people') ?? undefined;
    for (;;) {
      const rows = await this.prisma.user.findMany({
        where: { accountType: 'individual' },
        orderBy: { id: 'asc' },
        take: SEARCH_BACKFILL_BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: {
          id: true, fullName: true, username: true, avatarUrl: true, location: true,
          accountRole: true, skills: true, verificationBadge: true, accountType: true,
          accountState: true, visibility: true, allowAlertMatching: true, deletedAt: true,
          dateOfBirth: true, updatedAt: true,
          educations: { select: { institutionName: true }, orderBy: { startYear: 'desc' } },
          employment: { select: { title: true, organisationName: true }, orderBy: { startYear: 'desc' } },
        } satisfies Prisma.UserSelect,
      });
      if (rows.length === 0) break;
      const ops: OpenSearchBulkOperation[] = [];
      for (const row of rows) {
        const latest = row.employment[0];
        const headline = latest ? [latest.title, latest.organisationName].filter(Boolean).join(' · ') || null : null;
        const doc = buildPersonDocument({
          ...row,
          headline,
          schools: row.educations.map((e) => e.institutionName),
          employers: row.employment.map((j) => j.organisationName),
        });
        ops.push(doc ? this.indexOp('people', doc) : this.deleteOp('people', row.id));
      }
      await this.client.bulk(ops);
      count += rows.length;
      batch += 1;
      cursor = rows[rows.length - 1]!.id;
      await this.afterBatch('people', batch, count, cursor);
      if (rows.length < SEARCH_BACKFILL_BATCH) break;
    }
    await this.clearCursor('people');
    this.metrics?.recordIndex('indexed', count);
    return count;
  }

  private async backfillPosts(): Promise<number> {
    let count = 0;
    let batch = 0;
    let cursor = await this.getCursor('posts') ?? undefined;
    for (;;) {
      const rows = await this.prisma.post.findMany({
        where: {},
        orderBy: { id: 'asc' },
        take: SEARCH_BACKFILL_BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: {
          id: true, postType: true, title: true, body: true, accountType: true, accountId: true,
          status: true, deletedAt: true, publishedAt: true, updatedAt: true,
          author: { select: { id: true, fullName: true, username: true, avatarUrl: true } },
        } satisfies Prisma.PostSelect,
      });
      if (rows.length === 0) break;
      const ops: OpenSearchBulkOperation[] = [];
      for (const row of rows) {
        const doc = buildPostDocument(row);
        ops.push(doc ? this.indexOp('posts', doc) : this.deleteOp('posts', row.id));
      }
      await this.client.bulk(ops);
      count += rows.length;
      batch += 1;
      cursor = rows[rows.length - 1]!.id;
      await this.afterBatch('posts', batch, count, cursor);
      if (rows.length < SEARCH_BACKFILL_BATCH) break;
    }
    await this.clearCursor('posts');
    this.metrics?.recordIndex('indexed', count);
    return count;
  }

  private async backfillOrganisations(): Promise<number> {
    let count = 0;
    let batch = 0;
    let cursor = await this.getCursor('organisations') ?? undefined;
    for (;;) {
      const rows = await this.prisma.organization.findMany({
        where: {},
        orderBy: { id: 'asc' },
        take: SEARCH_BACKFILL_BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: {
          id: true, legalName: true, slug: true, logoUrl: true, city: true, verified: true,
          industry: true, status: true, deletedAt: true, updatedAt: true,
        } satisfies Prisma.OrganizationSelect,
      });
      if (rows.length === 0) break;
      const ops: OpenSearchBulkOperation[] = rows.map((row) => {
        const doc = buildOrganisationDocument(row);
        return doc ? this.indexOp('organisations', doc) : this.deleteOp('organisations', row.id);
      });
      await this.client.bulk(ops);
      count += rows.length;
      batch += 1;
      cursor = rows[rows.length - 1]!.id;
      await this.afterBatch('organisations', batch, count, cursor);
      if (rows.length < SEARCH_BACKFILL_BATCH) break;
    }
    await this.clearCursor('organisations');
    this.metrics?.recordIndex('indexed', count);
    return count;
  }

  private async backfillInstitutions(): Promise<number> {
    let count = 0;
    let batch = 0;
    let cursor = await this.getCursor('institutions') ?? undefined;
    for (;;) {
      const rows = await this.prisma.institution.findMany({
        where: {},
        orderBy: { institutionId: 'asc' },
        take: SEARCH_BACKFILL_BATCH,
        ...(cursor ? { cursor: { institutionId: cursor }, skip: 1 } : {}),
        select: {
          institutionId: true, name: true, slug: true, logoUrl: true, city: true, verified: true,
          type: true, status: true, deletedAt: true, updatedAt: true,
        } satisfies Prisma.InstitutionSelect,
      });
      if (rows.length === 0) break;
      const ops: OpenSearchBulkOperation[] = rows.map((row) => {
        const doc = buildInstitutionDocument({
          id: row.institutionId, name: row.name, slug: row.slug, logoUrl: row.logoUrl,
          city: row.city, verified: row.verified, type: row.type, status: row.status,
          deletedAt: row.deletedAt, updatedAt: row.updatedAt,
        });
        return doc ? this.indexOp('organisations', doc) : this.deleteOp('organisations', row.institutionId);
      });
      await this.client.bulk(ops);
      count += rows.length;
      batch += 1;
      cursor = rows[rows.length - 1]!.institutionId;
      await this.afterBatch('institutions', batch, count, cursor);
      if (rows.length < SEARCH_BACKFILL_BATCH) break;
    }
    await this.clearCursor('institutions');
    this.metrics?.recordIndex('indexed', count);
    return count;
  }

  private indexOp(kind: 'people' | 'posts' | 'organisations', doc: SearchDocument): OpenSearchBulkOperation {
    return {
      type: 'index',
      index: searchIndexName(kind, this.client.indexPrefix),
      id: doc.id,
      version: doc.searchVersion,
      document: doc as unknown as Record<string, unknown>,
    };
  }

  private deleteOp(kind: 'people' | 'posts' | 'organisations', id: string): OpenSearchBulkOperation {
    return { type: 'delete', index: searchIndexName(kind, this.client.indexPrefix), id, version: Date.now() };
  }
}
