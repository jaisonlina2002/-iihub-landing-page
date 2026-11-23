import { Injectable } from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { OpenSearchClient, type OpenSearchBulkOperation } from '../../../libs/search/opensearch.client';
import {
  buildInstitutionDocument,
  buildOrganisationDocument,
  buildPersonDocument,
  buildPostDocument,
  type SearchDocument,
} from '../index/search-documents';
import { entityIdFromPayload, searchEntityForSubject, type SearchEntity } from '../index/search-events';
import {
  SEARCH_INDEX_DEFINITIONS,
  SEARCH_INDEX_KINDS,
  searchAlias,
  searchIndexName,
  type SearchIndexKind,
} from '../index/search-indices';

export interface SearchEventInput {
  subject: string;
  payload: unknown;
}

export interface SearchBatchResult {
  /** Events handed to the batch, including ones search does not index. */
  events: number;
  /** Distinct entities after duplicate events in the same batch are merged. */
  unique: number;
  indexed: number;
  deleted: number;
  ignored: number;
}

export function indexKindFor(entity: SearchEntity): SearchIndexKind {
  if (entity === 'person') return 'people';
  if (entity === 'post') return 'posts';
  return 'organisations';
}

/**
 * Turns "this entity changed" events into index writes.
 *
 * It always reads the current row from PostgreSQL, so the index converges on
 * the source of truth even when events arrive twice or out of order. A row
 * that is deleted, suspended or unpublished becomes a delete. Private and
 * under-18 profiles stay indexed as card-only documents; query-time checks
 * enforce who can see them.
 * Writes go out as one bulk request per batch.
 */
@Injectable()
export class SearchIndexService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly client: OpenSearchClient,
  ) {}

  /**
   * Creates the search indices when missing and applies safe cluster/index
   * settings. Safe on every start.
   */
  async ensureIndices(): Promise<void> {
    await this.client.ensureClusterSettings();
    await this.client.ensureIndexTemplates();
    for (const kind of SEARCH_INDEX_KINDS) {
      const index = searchIndexName(kind, this.client.indexPrefix);
      await this.client.ensureIndex(index, SEARCH_INDEX_DEFINITIONS[kind]);
      await this.client.ensureAlias(searchAlias(kind, this.client.indexPrefix), index);
    }
  }

  async applyBatch(events: readonly SearchEventInput[]): Promise<SearchBatchResult> {
    const desired = new Map<string, { entity: SearchEntity; id: string }>();
    let ignored = 0;

    for (const event of events) {
      const entity = searchEntityForSubject(event.subject);
      if (entity === null) {
        ignored += 1;
        continue;
      }
      const id = entityIdFromPayload(entity, event.payload);
      if (id === null) {
        ignored += 1;
        continue;
      }
      // Two events for the same person in one batch need one read and one write.
      desired.set(`${entity}:${id}`, { entity, id });
    }

    const operations: OpenSearchBulkOperation[] = [];
    let indexed = 0;
    let deleted = 0;

    for (const { entity, id } of desired.values()) {
      const index = searchIndexName(indexKindFor(entity), this.client.indexPrefix);
      const document = await this.loadDocument(entity, id);
      if (document === null) {
        // The row is gone or no longer public. The delete carries the processing
        // time as its version so it beats any copy built from an earlier row;
        // a real edit after this moment has a later `updatedAt` and re-indexes.
        operations.push({ type: 'delete', index, id, version: Date.now() });
        deleted += 1;
      } else {
        operations.push({
          type: 'index',
          index,
          id,
          version: document.searchVersion,
          document: document as unknown as Record<string, unknown>,
        });
        indexed += 1;
      }
    }

    await this.client.bulk(operations);

    return {
      events: events.length,
      unique: desired.size,
      indexed,
      deleted,
      ignored,
    };
  }

  private async loadDocument(entity: SearchEntity, id: string): Promise<SearchDocument | null> {
    if (entity === 'person') return this.loadPerson(id);
    if (entity === 'post') return this.loadPost(id);
    if (entity === 'organization') return this.loadOrganisation(id);
    return this.loadInstitution(id);
  }

  private async loadPerson(id: string): Promise<SearchDocument | null> {
    // The select is the privacy boundary: private columns are never indexed.
    // dateOfBirth is read only to compute the minor flag; it is never stored in the document.
    const row = await this.prisma.user.findUnique({
      where: { id },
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
        employment: {
          select: { title: true, organisationName: true },
          orderBy: { startYear: 'desc' },
        },
      } satisfies Prisma.UserSelect,
    });
    if (row === null) return null;

    const latest = row.employment[0];
    const headline = latest
      ? [latest.title, latest.organisationName].filter(Boolean).join(' · ') || null
      : null;

    return buildPersonDocument({
      ...row,
      headline,
      schools: row.educations.map((education) => education.institutionName),
      employers: row.employment.map((job) => job.organisationName),
    });
  }

  private async loadPost(id: string): Promise<SearchDocument | null> {
    const row = await this.prisma.post.findUnique({
      where: { id },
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
    if (row === null) return null;
    return buildPostDocument(row);
  }

  private async loadOrganisation(id: string): Promise<SearchDocument | null> {
    const row = await this.prisma.organization.findUnique({
      where: { id },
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
    if (row === null) return null;
    return buildOrganisationDocument(row);
  }

  private async loadInstitution(id: string): Promise<SearchDocument | null> {
    const row = await this.prisma.institution.findUnique({
      where: { institutionId: id },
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
    if (row === null) return null;
    return buildInstitutionDocument({
      id: row.institutionId,
      name: row.name,
      slug: row.slug,
      logoUrl: row.logoUrl,
      city: row.city,
      verified: row.verified,
      type: row.type,
      status: row.status,
      deletedAt: row.deletedAt,
      updatedAt: row.updatedAt,
    });
  }
}
