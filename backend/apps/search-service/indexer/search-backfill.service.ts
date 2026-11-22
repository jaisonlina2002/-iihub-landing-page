import { Inject, Injectable, Logger, OnApplicationBootstrap, Optional } from '@nestjs/common';

import { runsBackgroundWork } from '../../../libs/common/app-role';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import { OpenSearchClient, type OpenSearchBulkOperation } from '../../../libs/search/opensearch.client';
import {
  buildInstitutionDocument,
  buildOrganisationDocument,
  buildPersonDocument,
  buildPostDocument,
  type SearchDocument,
} from '../index/search-documents';
import { SEARCH_INDEX_DEFINITIONS, SEARCH_INDEX_KINDS, searchIndexName } from '../index/search-indices';

export const SEARCH_BACKFILL_BATCH = 200;

export interface SearchBackfillResult {
  people: number;
  posts: number;
  organisations: number;
  institutions: number;
}

export function searchBackfillEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!runsBackgroundWork(env)) return false;
  if (env.NODE_ENV === 'test') return false;
  return (env.SEARCH_BACKFILL ?? '').trim().toLowerCase() === 'on';
}

/**
 * Initial backfill: keyset-walks PostgreSQL and bulk-writes current snapshots
 * through the same document builders the indexer uses. Idempotent because
 * writes use external_gte versioning by searchVersion.
 */
@Injectable()
export class SearchBackfillService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SearchBackfillService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: OpenSearchClient,
    @Optional() private readonly metrics?: SearchMetricsService,
  ) {}

  onApplicationBootstrap(): void {
    if (!searchBackfillEnabled()) return;
    if (!this.client.isEnabled()) {
      this.logger.warn('search.backfill.off OpenSearch is not configured.');
      return;
    }
    void this.run().catch((error: unknown) =>
      this.logger.error(`search.backfill.failed ${error instanceof Error ? error.message.slice(0, 200) : 'unknown'}`),
    );
  }

  async run(): Promise<SearchBackfillResult> {
    await this.ensureIndices();
    const result: SearchBackfillResult = {
      people: await this.backfillPeople(),
      posts: await this.backfillPosts(),
      organisations: await this.backfillOrganisations(),
      institutions: await this.backfillInstitutions(),
    };
    this.logger.log(`search.backfill.done ${JSON.stringify(result)}`);
    return result;
  }

  private async ensureIndices(): Promise<void> {
    for (const kind of SEARCH_INDEX_KINDS) {
      await this.client.ensureIndex(searchIndexName(kind, this.client.indexPrefix), SEARCH_INDEX_DEFINITIONS[kind]);
    }
  }

  private async backfillPeople(): Promise<number> {
    let count = 0;
    let cursor: string | undefined;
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
        },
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
      cursor = rows[rows.length - 1]!.id;
      if (rows.length < SEARCH_BACKFILL_BATCH) break;
    }
    this.metrics?.recordIndex('indexed', count);
    return count;
  }

  private async backfillPosts(): Promise<number> {
    let count = 0;
    let cursor: string | undefined;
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
        },
      });
      if (rows.length === 0) break;
      const ops: OpenSearchBulkOperation[] = [];
      for (const row of rows) {
        const doc = buildPostDocument(row);
        ops.push(doc ? this.indexOp('posts', doc) : this.deleteOp('posts', row.id));
      }
      await this.client.bulk(ops);
      count += rows.length;
      cursor = rows[rows.length - 1]!.id;
      if (rows.length < SEARCH_BACKFILL_BATCH) break;
    }
    this.metrics?.recordIndex('indexed', count);
    return count;
  }

  private async backfillOrganisations(): Promise<number> {
    let count = 0;
    let cursor: string | undefined;
    for (;;) {
      const rows = await this.prisma.organization.findMany({
        where: {},
        orderBy: { id: 'asc' },
        take: SEARCH_BACKFILL_BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: {
          id: true, legalName: true, slug: true, logoUrl: true, city: true, verified: true,
          industry: true, status: true, deletedAt: true, updatedAt: true,
        },
      });
      if (rows.length === 0) break;
      const ops: OpenSearchBulkOperation[] = rows.map((row) => {
        const doc = buildOrganisationDocument(row);
        return doc ? this.indexOp('organisations', doc) : this.deleteOp('organisations', row.id);
      });
      await this.client.bulk(ops);
      count += rows.length;
      cursor = rows[rows.length - 1]!.id;
      if (rows.length < SEARCH_BACKFILL_BATCH) break;
    }
    this.metrics?.recordIndex('indexed', count);
    return count;
  }

  private async backfillInstitutions(): Promise<number> {
    let count = 0;
    let cursor: string | undefined;
    for (;;) {
      const rows = await this.prisma.institution.findMany({
        where: {},
        orderBy: { institutionId: 'asc' },
        take: SEARCH_BACKFILL_BATCH,
        ...(cursor ? { cursor: { institutionId: cursor }, skip: 1 } : {}),
        select: {
          institutionId: true, name: true, slug: true, logoUrl: true, city: true, verified: true,
          type: true, status: true, deletedAt: true, updatedAt: true,
        },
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
      cursor = rows[rows.length - 1]!.institutionId;
      if (rows.length < SEARCH_BACKFILL_BATCH) break;
    }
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
