import { createHash } from 'node:crypto';

import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { SearchMetricsService, type SearchMetricKind } from '../../../libs/metrics/search-metrics.service';
import { OpenSearchClient, OpenSearchUnavailableError } from '../../../libs/search/opensearch.client';
import { visiblePostSql, viewerScope } from '../../feed-service/posts/post-visibility';
import { isMinor } from '../index/search-documents';
import { searchAlias } from '../index/search-indices';
import { SearchPrivacyService } from './search-privacy.service';

export const SEARCH_MIN_CHARS = 2;
/** Post titles are matched with pg_trgm, which has nothing to look up below three characters. */
const POST_SEARCH_MIN_CHARS = 3;
/** How many of the newest posts step 1 reads before giving up and asking the trigram index. */
const POST_SEARCH_WINDOW = 20000;
/** Extra candidates step 1 keeps so blocked authors removed afterwards do not shrink the page. */
const POST_SEARCH_BLOCK_SLACK = 20;
export const SEARCH_MAX_CHARS = 80;
export const SEARCH_MAX_PAGE = 20;
export const SUGGEST_PER_KIND = 3;
export const SUGGEST_TOTAL = 8;
const OS_SEARCH_TIMEOUT_MS = 300;
const SEARCH_CACHE_TTL_SECONDS = 45;

type ViewerBucket = 'signed-out' | 'adult' | 'minor-safe';

export type SearchKind = 'people' | 'posts' | 'orgs';

export interface SearchFilters {
  /** People only: a college, school or organisation or city name, matched as "contains". */
  school?: string;
  org?: string;
  city?: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

type Pattern = { like: string; prefix: string; text: string };

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Turns what was typed into a safe, lower-case "contains" pattern, or throws if it is too short or long. */
export function likePattern(raw: string): Pattern {
  const text = raw.trim().replace(/\s+/g, ' ').toLowerCase();
  if (text.length < SEARCH_MIN_CHARS) throw new BadRequestException(`Type at least ${SEARCH_MIN_CHARS} characters.`);
  if (text.length > SEARCH_MAX_CHARS) throw new BadRequestException(`Search is limited to ${SEARCH_MAX_CHARS} characters.`);
  const escaped = escapeLike(text);
  return { like: `%${escaped}%`, prefix: `${escaped}%`, text };
}

const SEP = '\u0001';
const encode = (parts: (string | number)[]) => Buffer.from(parts.join(SEP)).toString('base64url');
function decode(cursor: string | null | undefined, length: number): string[] | null {
  if (!cursor) return null;
  const parts = Buffer.from(cursor, 'base64url').toString().split(SEP);
  if (parts.length !== length || parts.some((part) => part.length > 300)) throw new BadRequestException('Invalid cursor');
  return parts;
}
const UUID = /^[0-9a-f-]{36}$/i;
const invalid = () => new BadRequestException('Invalid cursor');

type OsHit = { _source?: Record<string, unknown>; sort?: unknown[] };

function source(hit: OsHit): Record<string, unknown> {
  return hit._source ?? {};
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/**
 * Search (Release 1): people, posts and organisations.
 *
 * OpenSearch is the primary path. PostgreSQL (pg_trgm) is the fallback when
 * OpenSearch is unavailable. Query rules: private profiles match name+username
 * only; minors/unknown age match name only, never appear in signed-out search,
 * and get no personalised ranking. Query text is never stored or logged.
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly os: OpenSearchClient,
    private readonly privacy: SearchPrivacyService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly metrics: SearchMetricsService,
  ) {}

  private async viewerBucket(viewerId: string | null): Promise<ViewerBucket> {
    if (!viewerId) return 'signed-out';
    const user = await this.prisma.user.findUnique({ where: { id: viewerId }, select: { dateOfBirth: true } });
    if (!user) return 'minor-safe';
    return isMinor(user.dateOfBirth) ? 'minor-safe' : 'adult';
  }

  private cacheKey(parts: Record<string, unknown>): string {
    const hash = createHash('sha256').update(JSON.stringify(parts)).digest('hex');
    return `search:cache:v1:${hash}`;
  }

  private async cacheGet<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.redis.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  private async cacheSet(key: string, value: unknown): Promise<void> {
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', SEARCH_CACHE_TTL_SECONDS);
    } catch {
      // Cache is best-effort; search must still answer.
    }
  }

  private recordFallback(kind: SearchMetricKind): void {
    this.metrics.recordFallback(kind);
    this.logger.warn(`search.fallback ${kind}`);
  }

  async suggest(viewerId: string | null, q: string) {
    const p = likePattern(q);
    const bucket = await this.viewerBucket(viewerId);
    const key = this.cacheKey({ kind: 'suggest', bucket, q: p.text });
    const cached = await this.cacheGet<{ people: Record<string, unknown>[]; orgs: Record<string, unknown>[]; posts: Record<string, unknown>[] }>(key);
    let result: { people: Record<string, unknown>[]; orgs: Record<string, unknown>[]; posts: Record<string, unknown>[] };
    if (cached) {
      result = cached;
    } else if (this.os.isEnabled()) {
      try {
        result = await this.suggestOpenSearch(viewerId, p);
      } catch (error) {
        if (error instanceof OpenSearchUnavailableError) {
          this.recordFallback('suggest');
          result = await this.suggestPostgres(viewerId, p);
        } else {
          throw error;
        }
      }
      await this.cacheSet(key, result);
    } else {
      result = await this.suggestPostgres(viewerId, p);
      await this.cacheSet(key, result);
    }
    const [people, orgs, posts] = await Promise.all([
      this.privacy.recheckPeople(viewerId, result.people),
      this.privacy.recheckOrgs(result.orgs),
      this.privacy.recheckPosts(viewerId, result.posts),
    ]);
    return { people, orgs, posts };
  }

  async search(viewerId: string | null, q: string, kind: SearchKind, filters: SearchFilters, cursor: string | undefined, limit = 15) {
    const p = likePattern(q);
    const take = Math.min(Math.max(limit, 1), SEARCH_MAX_PAGE);
    const bucket = await this.viewerBucket(viewerId);
    const key = this.cacheKey({
      kind,
      bucket,
      q: p.text,
      school: filters.school?.trim().toLowerCase().slice(0, SEARCH_MAX_CHARS) ?? '',
      org: filters.org?.trim().toLowerCase().slice(0, SEARCH_MAX_CHARS) ?? '',
      city: filters.city?.trim().toLowerCase().slice(0, SEARCH_MAX_CHARS) ?? '',
      cursor: cursor ?? '',
      limit: take,
    });
    const cached = await this.cacheGet<Page<Record<string, unknown>>>(key);
    let page: Page<Record<string, unknown>>;
    if (cached) {
      page = cached;
    } else if (this.os.isEnabled()) {
      try {
        if (kind === 'people') page = await this.peopleOpenSearch(viewerId, p, filters, cursor, take);
        else if (kind === 'orgs') page = await this.orgsOpenSearch(p, cursor, take);
        else page = await this.postsOpenSearch(viewerId, p, cursor, take);
      } catch (error) {
        if (error instanceof OpenSearchUnavailableError) {
          this.recordFallback(kind);
          page = await this.searchPostgres(viewerId, p, kind, filters, cursor, take);
        } else {
          throw error;
        }
      }
      await this.cacheSet(key, page);
    } else {
      page = await this.searchPostgres(viewerId, p, kind, filters, cursor, take);
      await this.cacheSet(key, page);
    }
    if (kind === 'people') return { ...page, items: await this.privacy.recheckPeople(viewerId, page.items) };
    if (kind === 'orgs') return { ...page, items: await this.privacy.recheckOrgs(page.items) };
    return { ...page, items: await this.privacy.recheckPosts(viewerId, page.items) };
  }

  private searchPostgres(viewerId: string | null, p: Pattern, kind: SearchKind, filters: SearchFilters, cursor: string | undefined, take: number) {
    if (kind === 'people') return this.peoplePostgres(viewerId, p, filters, cursor, take);
    if (kind === 'orgs') return this.orgsPostgres(p, cursor, take);
    return this.postsPostgres(viewerId, p, cursor, take);
  }

  private osIndex(kind: SearchKind): string {
    const name = kind === 'people' ? 'people' : kind === 'posts' ? 'posts' : 'organisations';
    return searchAlias(name, this.os.indexPrefix);
  }

  private decodeOsCursor(cursor: string | null | undefined, length: number): unknown[] | null {
    if (!cursor) return null;
    try {
      const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString());
      if (!Array.isArray(parsed) || parsed.length !== length) throw invalid();
      return parsed as unknown[];
    } catch {
      throw invalid();
    }
  }

  private encodeOsCursor(sort: unknown[] | undefined): string | null {
    if (!Array.isArray(sort) || sort.length === 0) return null;
    return Buffer.from(JSON.stringify(sort)).toString('base64url');
  }

  private async osSearch(index: string, body: Record<string, unknown>) {
    const response = await this.os.search(index, body, OS_SEARCH_TIMEOUT_MS);
    const hits = (((response.hits as Record<string, unknown>)?.hits ?? []) as OsHit[]);
    return hits;
  }

  private minorFilter(viewerId: string | null): Array<Record<string, unknown>> {
    return viewerId === null ? [{ term: { minor: false } }] : [];
  }

  private peopleQuery(p: Pattern): Record<string, unknown> {
    const handle = p.text.replace(/^@+/, '') || p.text;
    return {
      bool: {
        should: [
          { term: { 'fullName.keyword': { value: p.text, boost: 8 } } },
          { term: { usernameSearch: { value: handle, boost: 8 } } },
          { match: { 'fullName.prefix': { query: p.text, boost: 4 } } },
          { match: { 'usernameSearch.prefix': { query: handle, boost: 4 } } },
          { match: { 'fullName.text': { query: p.text, boost: 2 } } },
          { match: { 'usernameSearch.text': { query: handle, boost: 2 } } },
          { match: { fullName: { query: p.text, boost: 1 } } },
        ],
        minimum_should_match: 1,
      },
    };
  }

  private peopleFilters(viewerId: string | null, filters: SearchFilters): Array<Record<string, unknown>> {
    const out: Array<Record<string, unknown>> = [...this.minorFilter(viewerId)];
    const part = (value?: string) => value?.trim().toLowerCase().slice(0, SEARCH_MAX_CHARS);
    const school = part(filters.school);
    const org = part(filters.org);
    const city = part(filters.city);
    if (school) out.push({ match: { schools: school } });
    if (org) out.push({ match: { employers: org } });
    if (city) out.push({ match: { location: city } });
    return out;
  }

  private mapPerson(hit: OsHit): Record<string, unknown> {
    const s = source(hit);
    return {
      id: asString(s.id),
      fullName: asString(s.fullName),
      username: asString(s.username),
      avatarUrl: asString(s.avatarUrl),
      location: asString(s.location),
      personas: asStringArray(s.personas),
    };
  }

  private mapOrg(hit: OsHit): Record<string, unknown> {
    const s = source(hit);
    return {
      id: asString(s.id),
      kind: asString(s.kind),
      name: asString(s.name),
      slug: asString(s.slug),
      logoUrl: asString(s.logoUrl),
      city: asString(s.city),
      verified: s.verified === true,
    };
  }

  private mapPost(hit: OsHit): Record<string, unknown> {
    const s = source(hit);
    const body = asString(s.body);
    return {
      id: asString(s.id),
      postType: asString(s.postType),
      title: asString(s.title),
      excerpt: body ? body.slice(0, 240) : null,
      publishedAt: asString(s.publishedAt),
      author: {
        displayName: asString(s.authorName),
        avatarUrl: asString(s.authorAvatarUrl),
        username: asString(s.authorUsername),
      },
    };
  }

  private async suggestOpenSearch(viewerId: string | null, p: Pattern) {
    const takePeople = 3;
    const takeOrgs = 3;
    const takePosts = 2;
    const [people, orgs, posts] = await Promise.all([
      this.peopleOpenSearch(viewerId, p, {}, undefined, takePeople),
      this.orgsOpenSearch(p, undefined, takeOrgs),
      p.text.length >= POST_SEARCH_MIN_CHARS ? this.postsOpenSearch(viewerId, p, undefined, takePosts) : Promise.resolve({ items: [], nextCursor: null }),
    ]);
    const items = {
      people: people.items.slice(0, takePeople),
      orgs: orgs.items.slice(0, takeOrgs),
      posts: posts.items.slice(0, takePosts),
    };
    // Keep total around 8.
    const total = items.people.length + items.orgs.length + items.posts.length;
    if (total > SUGGEST_TOTAL) {
      items.posts = items.posts.slice(0, Math.max(0, SUGGEST_TOTAL - items.people.length - items.orgs.length));
    }
    return items;
  }

  private async peopleOpenSearch(viewerId: string | null, p: Pattern, filters: SearchFilters, cursor: string | null | undefined, take: number): Promise<Page<Record<string, unknown>>> {
    const searchAfter = this.decodeOsCursor(cursor, 3);
    const body: Record<string, unknown> = {
      size: take + 1,
      track_total_hits: false,
      query: {
        bool: {
          must: [this.peopleQuery(p)],
          filter: this.peopleFilters(viewerId, filters),
        },
      },
      sort: [{ _score: 'desc' }, { fullName: 'asc' }, { id: 'asc' }],
      _source: ['id', 'fullName', 'username', 'avatarUrl', 'location', 'personas'],
    };
    if (searchAfter) body.search_after = searchAfter;
    const hits = await this.osSearch(this.osIndex('people'), body);
    const pageHits = hits.slice(0, take);
    const last = pageHits[pageHits.length - 1];
    return {
      items: pageHits.map((h) => this.mapPerson(h)),
      nextCursor: hits.length > take ? this.encodeOsCursor(last?.sort) : null,
    };
  }

  private async orgsOpenSearch(p: Pattern, cursor: string | null | undefined, take: number): Promise<Page<Record<string, unknown>>> {
    const searchAfter = this.decodeOsCursor(cursor, 3);
    const body: Record<string, unknown> = {
      size: take + 1,
      track_total_hits: false,
      query: {
        bool: {
          should: [
            { term: { 'name.keyword': { value: p.text, boost: 8 } } },
            { match: { 'name.prefix': { query: p.text, boost: 4 } } },
            { match: { 'name.text': { query: p.text, boost: 2 } } },
            { match: { name: { query: p.text, boost: 1 } } },
          ],
          minimum_should_match: 1,
        },
      },
      sort: [{ _score: 'desc' }, { name: 'asc' }, { id: 'asc' }],
      _source: ['id', 'kind', 'name', 'slug', 'logoUrl', 'city', 'verified'],
    };
    if (searchAfter) body.search_after = searchAfter;
    const hits = await this.osSearch(this.osIndex('orgs'), body);
    const pageHits = hits.slice(0, take);
    const last = pageHits[pageHits.length - 1];
    return {
      items: pageHits.map((h) => this.mapOrg(h)),
      nextCursor: hits.length > take ? this.encodeOsCursor(last?.sort) : null,
    };
  }

  private async postsOpenSearch(viewerId: string | null, p: Pattern, cursor: string | null | undefined, take: number): Promise<Page<Record<string, unknown>>> {
    if (p.text.length < POST_SEARCH_MIN_CHARS) return { items: [], nextCursor: null };
    const searchAfter = this.decodeOsCursor(cursor, 2);
    // Query rules for posts in OS path are mainly index-side eligibility; privacy re-check happens in next step.
    void viewerId;
    const body: Record<string, unknown> = {
      size: take + 1,
      track_total_hits: false,
      query: {
        bool: {
          should: [
            { match: { 'title.prefix': { query: p.text, boost: 4 } } },
            { match: { title: { query: p.text, boost: 3 } } },
            { match: { body: { query: p.text, boost: 1 } } },
            { match: { authorName: { query: p.text, boost: 1 } } },
          ],
          minimum_should_match: 1,
        },
      },
      sort: [{ _score: 'desc' }, { publishedAt: 'desc' }, { id: 'asc' }],
      _source: ['id', 'postType', 'title', 'body', 'publishedAt', 'authorName', 'authorAvatarUrl', 'authorUsername'],
    };
    if (searchAfter) body.search_after = searchAfter;
    const hits = await this.osSearch(this.osIndex('posts'), body);
    const pageHits = hits.slice(0, take);
    const last = pageHits[pageHits.length - 1];
    return {
      items: pageHits.map((h) => this.mapPost(h)),
      nextCursor: hits.length > take ? this.encodeOsCursor(last?.sort) : null,
    };
  }

  private async suggestPostgres(viewerId: string | null, p: Pattern) {
    const [people, orgs, posts] = await Promise.all([
      this.peoplePostgres(viewerId, p, {}, null, 3),
      this.orgsPostgres(p, null, 3),
      this.postsPostgres(viewerId, p, null, 2),
    ]);
    return { people: people.items, orgs: orgs.items, posts: posts.items };
  }

  // --- people (Postgres fallback) --------------------------------------------

  private async peoplePostgres(
    viewerId: string | null,
    p: Pattern,
    filters: SearchFilters,
    cursor: string | null | undefined,
    take: number,
  ): Promise<Page<Record<string, unknown>>> {
    const c = decode(cursor, 3);
    if (c && (!/^[0-3]$/.test(c[0]!) || !UUID.test(c[2]!))) throw invalid();
    const handle = p.text.replace(/^@+/, '') || p.text;
    const handleLike = `%${escapeLike(handle)}%`;
    const handlePrefix = `${escapeLike(handle)}%`;
    const fuzzy = handle.length >= 4 ? Prisma.sql`OR u.username % ${handle}` : Prisma.empty;
    const after = c ? Prisma.sql`AND (t.rank, t.lname, t.user_id) > (${Number(c[0])}::int, ${c[1]!}, ${c[2]!}::uuid)` : Prisma.empty;

    const part = (value?: string) => {
      const v = value?.trim().toLowerCase().slice(0, SEARCH_MAX_CHARS);
      return v ? `%${escapeLike(v)}%` : null;
    };
    const school = part(filters.school);
    const org = part(filters.org);
    const city = part(filters.city);
    const schoolSql = school
      ? Prisma.sql`AND EXISTS (SELECT 1 FROM user_education e WHERE e.user_id = u.user_id AND lower(e.institution_name) LIKE ${school})`
      : Prisma.empty;
    const orgSql = org
      ? Prisma.sql`AND EXISTS (SELECT 1 FROM user_employment e WHERE e.user_id = u.user_id AND lower(e.organisation_name) LIKE ${org})`
      : Prisma.empty;
    const citySql = city ? Prisma.sql`AND lower(coalesce(u.location, '')) LIKE ${city}` : Prisma.empty;
    const selfSql = viewerId ? Prisma.sql`AND u.user_id <> ${viewerId}::uuid` : Prisma.empty;
    const blockSql = viewerId
      ? Prisma.sql`AND NOT EXISTS (
            SELECT 1 FROM user_connections b
             WHERE b.status = 'blocked'
               AND ((b.requester_id = u.user_id AND b.addressee_id = ${viewerId}::uuid)
                 OR (b.requester_id = ${viewerId}::uuid AND b.addressee_id = u.user_id)))`
      : Prisma.empty;
    // Minors/unknown age never appear in signed-out search; they are name-only in signed-in search.
    const signedOutMinorSql = viewerId === null
      ? Prisma.sql`AND u.date_of_birth IS NOT NULL AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years')`
      : Prisma.empty;
    // Query rule: minors match name only. For signed-in viewers, do not match username for minors/unknown age.
    const usernameMatch = viewerId === null
      ? Prisma.sql`OR u.username LIKE ${handleLike} ${fuzzy}`
      : Prisma.sql`OR (u.date_of_birth IS NOT NULL AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years') AND (u.username LIKE ${handleLike} ${fuzzy}))`;
    const rankUsername = viewerId === null
      ? Prisma.sql`OR u.username LIKE ${handlePrefix}`
      : Prisma.sql`OR (u.date_of_birth IS NOT NULL AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years') AND u.username LIKE ${handlePrefix})`;
    const rankUsernameEq = viewerId === null
      ? Prisma.sql`u.username = ${handle}`
      : Prisma.sql`(u.date_of_birth IS NOT NULL AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years') AND u.username = ${handle})`;

    const rows = await this.prisma.$queryRaw<
      { user_id: string; full_name: string; username: string; avatar_url: string | null; location: string | null; account_role: string[]; verification_badge: boolean; rank: number; lname: string }[]
    >(Prisma.sql`
      SELECT * FROM (
        SELECT u.user_id, u.full_name, u.username, u.avatar_url, u.location, u.account_role, u.verification_badge,
               CASE WHEN ${rankUsernameEq} THEN 0
                    WHEN lower(u.full_name) LIKE ${p.prefix} ${rankUsername} THEN 1
                    WHEN lower(u.full_name) LIKE ${p.like} ${usernameMatch} THEN 2
                    ELSE 3 END AS rank,
               lower(u.full_name) AS lname
        FROM users u
        WHERE u.deleted_at IS NULL AND u.account_type = 'individual' AND u.account_state = 'active'
          AND u.visibility = 'public' AND u.allow_alert_matching
          ${selfSql}
          ${signedOutMinorSql}
          AND (lower(u.full_name) LIKE ${p.like} ${usernameMatch})
          ${blockSql}
          ${schoolSql} ${orgSql} ${citySql}
      ) t
      WHERE true ${after}
      ORDER BY t.rank, t.lname, t.user_id
      LIMIT ${take + 1}
    `);
    const items = rows.slice(0, take);
    const last = items[items.length - 1];
    return {
      items: items.map((r) => ({
        id: r.user_id,
        fullName: r.full_name,
        username: r.username,
        avatarUrl: r.avatar_url,
        location: r.location,
        personas: r.account_role,
        // The work-email tick (public profiles only reach this list).
        verified: r.verification_badge,
      })),
      nextCursor: rows.length > take && last ? encode([last.rank, last.lname, last.user_id]) : null,
    };
  }

  // --- organisations and institutions ------------------------------------------

  private async orgsPostgres(p: Pattern, cursor: string | null | undefined, take: number): Promise<Page<Record<string, unknown>>> {
    const c = decode(cursor, 3);
    if (c && (!/^[01]$/.test(c[0]!) || !UUID.test(c[2]!))) throw invalid();
    const after = c ? Prisma.sql`AND (t.rank, t.lname, t.id) > (${Number(c[0])}::int, ${c[1]!}, ${c[2]!}::uuid)` : Prisma.empty;
    const rows = await this.prisma.$queryRaw<
      { id: string; kind: string; name: string; slug: string | null; logo_url: string | null; city: string | null; verified: boolean; rank: number; lname: string }[]
    >(Prisma.sql`
      SELECT * FROM (
        SELECT o.id, 'organization' AS kind, o.legal_name AS name, o.slug, o.logo_url, o.city, o.verified,
               CASE WHEN lower(o.legal_name) LIKE ${p.prefix} THEN 0 ELSE 1 END AS rank, lower(o.legal_name) AS lname
          FROM organizations o
         WHERE o.deleted_at IS NULL AND o.status = 'approved' AND o.slug IS NOT NULL AND lower(o.legal_name) LIKE ${p.like}
        UNION ALL
        SELECT i.institution_id, 'institution', i.name, i.slug, i.logo_url, i.city, i.verified,
               CASE WHEN lower(i.name) LIKE ${p.prefix} THEN 0 ELSE 1 END, lower(i.name)
          FROM institutions i
         WHERE i.deleted_at IS NULL AND i.status = 'approved' AND i.slug IS NOT NULL AND lower(i.name) LIKE ${p.like}
      ) t
      WHERE true ${after}
      ORDER BY t.rank, t.lname, t.id
      LIMIT ${take + 1}
    `);
    const items = rows.slice(0, take);
    const last = items[items.length - 1];
    return {
      items: items.map((r) => ({ id: r.id, kind: r.kind, name: r.name, slug: r.slug, logoUrl: r.logo_url, city: r.city, verified: r.verified })),
      nextCursor: rows.length > take && last ? encode([last.rank, last.lname, last.id]) : null,
    };
  }

  // --- posts -------------------------------------------------------------------

  private async postsPostgres(viewerId: string | null, p: Pattern, cursor: string | null | undefined, take: number): Promise<Page<Record<string, unknown>>> {
    const c = decode(cursor, 2);
    if (c && (Number.isNaN(Date.parse(c[0]!)) || !UUID.test(c[1]!))) throw invalid();
    if (p.text.length < POST_SEARCH_MIN_CHARS) return { items: [], nextCursor: null };
    const after = c ? Prisma.sql`AND (p.published_at, p.id) < (${new Date(c[0]!)}, ${c[1]!}::uuid)` : Prisma.empty;
    type Row = { id: string; post_type: string; title: string | null; body: string | null; published_at: Date; author_name: string; author_avatar: string | null; author_username: string | null };
    // Institution-only posts are found only by the people who may read them.
    const visible = visiblePostSql(await viewerScope(this.prisma, viewerId), Prisma.sql);
    const run = (candidates: Prisma.Sql) =>
      this.prisma.$queryRaw<Row[]>(Prisma.sql`
        WITH cand AS MATERIALIZED (${candidates})
        SELECT p.id, p.post_type, p.title, left(p.body, 240) AS body, p.published_at,
               a.full_name AS author_name, a.avatar_url AS author_avatar, a.username AS author_username
          FROM cand
          JOIN posts p ON p.id = cand.id
          JOIN users a ON a.user_id = p.author_id
         WHERE ${visible}${viewerId ? Prisma.sql` AND NOT EXISTS (
           SELECT 1 FROM user_connections b
            WHERE b.status = 'blocked'
              AND ((b.requester_id = p.author_id AND b.addressee_id = ${viewerId}::uuid)
                OR (b.requester_id = ${viewerId}::uuid AND b.addressee_id = p.author_id)))` : Prisma.empty}
         ORDER BY p.published_at DESC, p.id DESC
         LIMIT ${take + 1}
      `);
    let rows = await run(Prisma.sql`
      SELECT w.id FROM (
        SELECT p.id, p.title, p.published_at FROM posts p
         WHERE p.status = 'published' AND p.deleted_at IS NULL ${after}
         ORDER BY p.published_at DESC, p.id DESC
         LIMIT ${POST_SEARCH_WINDOW}) w
       WHERE lower(w.title) LIKE ${p.like}
       ORDER BY w.published_at DESC, w.id DESC
       LIMIT ${take + 1 + POST_SEARCH_BLOCK_SLACK}`);
    if (rows.length < take + 1) {
      rows = await run(Prisma.sql`
        SELECT p.id FROM posts p
         WHERE p.status = 'published' AND p.deleted_at IS NULL AND lower(p.title) LIKE ${p.like} ${after}`);
    }
    const items = rows.slice(0, take);
    const last = items[items.length - 1];
    return {
      items: items.map((r) => ({
        id: r.id,
        postType: r.post_type,
        title: r.title,
        excerpt: r.body,
        publishedAt: r.published_at,
        author: { displayName: r.author_name, avatarUrl: r.author_avatar, username: r.author_username },
      })),
      nextCursor: rows.length > take && last ? encode([last.published_at.toISOString(), last.id]) : null,
    };
  }
}
