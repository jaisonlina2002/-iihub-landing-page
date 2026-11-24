import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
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
import { searchAlias } from '../index/search-indices';

const RECONCILIATION_LOCK_KEY = 72101123;
const BATCH_SIZE = 200;
const NIGHTLY_MS = 24 * 60 * 60 * 1000;
const STARTUP_DELAY_MS = 60_000;

export function searchReconciliationEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    env.SEARCH_RECONCILIATION !== 'off' &&
    runsBackgroundWork(env) &&
    !!env.OPENSEARCH_URL &&
    env.NODE_ENV !== 'test'
  );
}

interface ReconcileCounts {
  scanned: number;
  reindexed: number;
  deleted: number;
  failed: number;
}

@Injectable()
export class SearchReconciliationService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SearchReconciliationService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: OpenSearchClient,
    private readonly metrics: SearchMetricsService,
  ) {}

  onApplicationBootstrap(): void {
    if (!runsBackgroundWork()) return;
    if (!searchReconciliationEnabled()) return;
    this.timer = setTimeout(() => {
      void this.runSafely('startup');
      this.timer = setInterval(() => void this.runSafely('nightly'), NIGHTLY_MS);
    }, STARTUP_DELAY_MS);
  }

  onModuleDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async runSafely(trigger: string): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.reconcileAll(trigger);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`search.reconcile.failed trigger=${trigger} error=${message}`);
      this.metrics.recordReconciliation('failed');
    } finally {
      this.running = false;
    }
  }

  async reconcileAll(trigger = 'manual'): Promise<void> {
    if (!this.client.isEnabled()) return;
    const locked = await this.tryLock();
    if (!locked) {
      this.logger.log(`search.reconcile.skip trigger=${trigger} reason=lock`);
      return;
    }
    this.logger.log(`search.reconcile.start trigger=${trigger}`);
    try {
      const people = await this.reconcilePeople();
      const posts = await this.reconcilePosts();
      const orgs = await this.reconcileOrganisations();
      const institutions = await this.reconcileInstitutions();
      this.logger.log(
        `search.reconcile.done trigger=${trigger} people=${JSON.stringify(people)} posts=${JSON.stringify(posts)} orgs=${JSON.stringify(orgs)} institutions=${JSON.stringify(institutions)}`,
      );
    } finally {
      await this.unlock();
    }
  }

  private async tryLock(): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ pg_try_advisory_lock: boolean }>>`
      SELECT pg_try_advisory_lock(${RECONCILIATION_LOCK_KEY})
    `;
    return rows[0]?.pg_try_advisory_lock === true;
  }

  private async unlock(): Promise<void> {
    try {
      await this.prisma.$queryRaw`SELECT pg_advisory_unlock(${RECONCILIATION_LOCK_KEY})`;
    } catch { /* best effort */ }
  }

  private async reconcilePeople(): Promise<ReconcileCounts> {
    const counts: ReconcileCounts = { scanned: 0, reindexed: 0, deleted: 0, failed: 0 };
    let cursor: string | null = null;
    const alias = searchAlias('people', this.client.indexPrefix);
    for (;;) {
      const rows: any[] = await this.prisma.user.findMany({
        where: cursor ? { id: { gt: cursor } } : undefined,
        orderBy: { id: 'asc' },
        take: BATCH_SIZE,
        select: {
          id: true,
          fullName: true,
          username: true,
          avatarUrl: true,
          location: true,
          accountRole: true,
          skills: true,
          verificationBadge: true,
          accountType: true,
          accountState: true,
          visibility: true,
          allowAlertMatching: true,
          deletedAt: true,
          dateOfBirth: true,
          updatedAt: true,
          educations: { select: { institutionName: true }, orderBy: { startYear: 'desc' } },
          employment: { select: { title: true, organisationName: true }, orderBy: { startYear: 'desc' } },
        } satisfies Prisma.UserSelect,
      });
      if (rows.length === 0) break;
      cursor = rows[rows.length - 1].id;
      counts.scanned += rows.length;
      const docs = rows.map((row: any) => {
        const latest = row.employment[0];
        const headline = latest ? [latest.title, latest.organisationName].filter(Boolean).join(' · ') || null : null;
        return buildPersonDocument({
          ...row,
          headline,
          schools: row.educations.map((education: any) => education.institutionName),
          employers: row.employment.map((job: any) => job.organisationName),
        });
      });
      const outcome = await this.applyReconcile(alias, rows.map((r: any) => r.id), docs, (os, doc) => {
        if (os.searchVersion !== doc.searchVersion) return true;
        const d = doc as any;
        return os.minor !== d.minor || os.private !== d.private;
      });
      counts.reindexed += outcome.reindexed;
      counts.deleted += outcome.deleted;
      counts.failed += outcome.failed;
    }
    this.metrics.recordReconciliation('checked', counts.scanned);
    if (counts.reindexed > 0) this.metrics.recordReconciliation('reindexed', counts.reindexed);
    if (counts.deleted > 0) this.metrics.recordReconciliation('deleted', counts.deleted);
    return counts;
  }

  private async reconcilePosts(): Promise<ReconcileCounts> {
    const counts: ReconcileCounts = { scanned: 0, reindexed: 0, deleted: 0, failed: 0 };
    let cursor: string | null = null;
    const alias = searchAlias('posts', this.client.indexPrefix);
    for (;;) {
      const rows: any[] = await this.prisma.post.findMany({
        where: cursor ? { id: { gt: cursor } } : undefined,
        orderBy: { id: 'asc' },
        take: BATCH_SIZE,
        select: {
          id: true,
          postType: true,
          title: true,
          body: true,
          accountType: true,
          accountId: true,
          status: true,
          deletedAt: true,
          publishedAt: true,
          updatedAt: true,
          author: { select: { id: true, fullName: true, username: true, avatarUrl: true } },
        } satisfies Prisma.PostSelect,
      });
      if (rows.length === 0) break;
      cursor = rows[rows.length - 1].id;
      counts.scanned += rows.length;
      const docs = rows.map((row: any) => buildPostDocument(row));
      const outcome = await this.applyReconcile(alias, rows.map((r: any) => r.id), docs);
      counts.reindexed += outcome.reindexed;
      counts.deleted += outcome.deleted;
      counts.failed += outcome.failed;
    }
    this.metrics.recordReconciliation('checked', counts.scanned);
    if (counts.reindexed > 0) this.metrics.recordReconciliation('reindexed', counts.reindexed);
    if (counts.deleted > 0) this.metrics.recordReconciliation('deleted', counts.deleted);
    return counts;
  }

  private async reconcileOrganisations(): Promise<ReconcileCounts> {
    const counts: ReconcileCounts = { scanned: 0, reindexed: 0, deleted: 0, failed: 0 };
    let cursor: string | null = null;
    const alias = searchAlias('organisations', this.client.indexPrefix);
    for (;;) {
      const rows: any[] = await this.prisma.organization.findMany({
        where: cursor ? { id: { gt: cursor } } : undefined,
        orderBy: { id: 'asc' },
        take: BATCH_SIZE,
        select: {
          id: true,
          legalName: true,
          slug: true,
          logoUrl: true,
          city: true,
          verified: true,
          industry: true,
          status: true,
          deletedAt: true,
          updatedAt: true,
        } satisfies Prisma.OrganizationSelect,
      });
      if (rows.length === 0) break;
      cursor = rows[rows.length - 1].id;
      counts.scanned += rows.length;
      const docs = rows.map((row: any) => buildOrganisationDocument(row));
      const outcome = await this.applyReconcile(alias, rows.map((r: any) => r.id), docs);
      counts.reindexed += outcome.reindexed;
      counts.deleted += outcome.deleted;
      counts.failed += outcome.failed;
    }
    this.metrics.recordReconciliation('checked', counts.scanned);
    if (counts.reindexed > 0) this.metrics.recordReconciliation('reindexed', counts.reindexed);
    if (counts.deleted > 0) this.metrics.recordReconciliation('deleted', counts.deleted);
    return counts;
  }

  private async reconcileInstitutions(): Promise<ReconcileCounts> {
    const counts: ReconcileCounts = { scanned: 0, reindexed: 0, deleted: 0, failed: 0 };
    let cursor: string | null = null;
    const alias = searchAlias('organisations', this.client.indexPrefix);
    for (;;) {
      const rows: any[] = await this.prisma.institution.findMany({
        where: cursor ? { institutionId: { gt: cursor } } : undefined,
        orderBy: { institutionId: 'asc' },
        take: BATCH_SIZE,
        select: {
          institutionId: true,
          name: true,
          slug: true,
          logoUrl: true,
          city: true,
          verified: true,
          type: true,
          status: true,
          deletedAt: true,
          updatedAt: true,
        } satisfies Prisma.InstitutionSelect,
      });
      if (rows.length === 0) break;
      cursor = rows[rows.length - 1].institutionId;
      counts.scanned += rows.length;
      const docs = rows.map((row: any) => buildInstitutionDocument(row));
      const outcome = await this.applyReconcile(alias, rows.map((r: any) => r.institutionId), docs);
      counts.reindexed += outcome.reindexed;
      counts.deleted += outcome.deleted;
      counts.failed += outcome.failed;
    }
    this.metrics.recordReconciliation('checked', counts.scanned);
    if (counts.reindexed > 0) this.metrics.recordReconciliation('reindexed', counts.reindexed);
    if (counts.deleted > 0) this.metrics.recordReconciliation('deleted', counts.deleted);
    return counts;
  }

  private async applyReconcile(
    alias: string,
    ids: string[],
    docs: Array<SearchDocument | null>,
    shouldReindex?: (osDoc: Record<string, unknown>, doc: SearchDocument) => boolean,
  ): Promise<{ reindexed: number; deleted: number; failed: number }> {
    const existing = await this.client.mget(alias, ids);
    const ops: OpenSearchBulkOperation[] = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const doc = docs[i];
      const osDoc = existing.get(id);
      if (!doc) {
        if (osDoc) {
          ops.push({ type: 'delete', index: alias, id, version: Date.now() });
        }
        continue;
      }
      const drift = !osDoc || (shouldReindex ? shouldReindex(osDoc, doc) : osDoc.searchVersion !== doc.searchVersion);
      if (drift) {
        const { searchVersion, ...document } = doc;
        ops.push({ type: 'index', index: alias, id, version: searchVersion, document });
      }
    }
    if (ops.length === 0) return { reindexed: 0, deleted: 0, failed: 0 };
    try {
      const result = await this.client.bulk(ops);
      return { reindexed: result.indexed, deleted: result.deleted, failed: 0 };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`search.reconcile.bulk_failed alias=${alias} size=${ops.length} error=${message}`);
      return { reindexed: 0, deleted: 0, failed: ops.length };
    }
  }
}