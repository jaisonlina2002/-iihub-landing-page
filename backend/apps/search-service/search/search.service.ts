import { createHash } from 'node:crypto';

import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { visiblePostSql, viewerScope } from '../../feed-service/posts/post-visibility';
import { SearchPrivacyService } from './search-privacy.service';

export function isMinor(dateOfBirth: Date | null | undefined): boolean {
  if (!(dateOfBirth instanceof Date) || Number.isNaN(dateOfBirth.getTime())) return true;
  const now = new Date();
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const month = now.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (month < 0 || (month === 0 && now.getUTCDate() < dateOfBirth.getUTCDate())) age -= 1;
  return age < 18;
}

export const SEARCH_MIN_CHARS = 2;
/** Post titles/FTS are matched with pg_trgm/tsvector; minimum 3 characters. */
const POST_SEARCH_MIN_CHARS = 3;
export const SEARCH_MAX_CHARS = 80;
export const SEARCH_MAX_PAGE = 20;
export const SUGGEST_PER_KIND = 3;
export const SUGGEST_TOTAL = 8;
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

/**
 * Builds a safe PostgreSQL tsquery string with :* prefix matching on the last term
 * so typeahead prefixes (e.g. "buil" -> "building") match via GIN.
 */
export function buildPrefixTsQuery(text: string): string | null {
  const tokens = text
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return null;
  return tokens.map((t, i) => (i === tokens.length - 1 ? `${t}:*` : t)).join(' & ');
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

/**
 * Search (Release 1): people, posts and organisations.
 *
 * PostgreSQL is the search engine (pg_trgm + tsvector). Results are cached in
 * Redis (best-effort) and re-checked for privacy before returning. Query rules:
 * private profiles match name+username only; minors/unknown age match name only,
 * never appear in signed-out search, and get no personalised ranking. Query text
 * is never stored or logged.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly privacy: SearchPrivacyService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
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

  async suggest(viewerId: string | null, q: string) {
    const p = likePattern(q);
    const bucket = await this.viewerBucket(viewerId);
    const key = this.cacheKey({ kind: 'suggest', bucket, q: p.text });
    const cached = await this.cacheGet<{ people: Record<string, unknown>[]; orgs: Record<string, unknown>[]; posts: Record<string, unknown>[] }>(key);
    let result: { people: Record<string, unknown>[]; orgs: Record<string, unknown>[]; posts: Record<string, unknown>[] };
    if (cached) {
      result = cached;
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
    } else {
      page = await this.searchPostgres(viewerId, p, kind, filters, cursor, take);
      await this.cacheSet(key, page);
    }
    let items: Record<string, unknown>[];
    if (kind === 'people') items = await this.privacy.recheckPeople(viewerId, page.items);
    else if (kind === 'orgs') items = await this.privacy.recheckOrgs(page.items);
    else items = await this.privacy.recheckPosts(viewerId, page.items);
    return { ...page, items };
  }

  private searchPostgres(viewerId: string | null, p: Pattern, kind: SearchKind, filters: SearchFilters, cursor: string | undefined, take: number) {
    if (kind === 'people') return this.peoplePostgres(viewerId, p, filters, cursor, take);
    if (kind === 'orgs') return this.orgsPostgres(p, cursor, take);
    return this.postsPostgres(viewerId, p, cursor, take);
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
    const c = decode(cursor, 5);
    if (c && (!/^[0-3]$/.test(c[0]!) || !/^-?\d+$/.test(c[1]!) || !/^-?\d+$/.test(c[2]!) || !UUID.test(c[4]!))) {
      throw invalid();
    }
    const handle = p.text.replace(/^@+/, '') || p.text;
    const handleLike = `%${escapeLike(handle)}%`;
    const handlePrefix = `${escapeLike(handle)}%`;
    const fuzzy = handle.length >= 4 ? Prisma.sql`OR lower(u.username) % ${handle}` : Prisma.empty;
    const after = c
      ? Prisma.sql`AND (t.rank, -t.proximity, -t.sim_bucket, t.lname, t.user_id) > (${Number(c[0])}::int, ${-Number(c[1])}::int, ${-Number(c[2])}::int, ${c[3]!}, ${c[4]!}::uuid)`
      : Prisma.empty;

    const part = (value?: string) => {
      const v = value?.trim().toLowerCase().slice(0, SEARCH_MAX_CHARS);
      return v ? `%${escapeLike(v)}%` : null;
    };
    const school = part(filters.school);
    const org = part(filters.org);
    const city = part(filters.city);
    const schoolSql = school
      ? Prisma.sql`AND EXISTS (SELECT 1 FROM user_education e WHERE e.user_id = u.user_id AND lower(f_unaccent(e.institution_name)) LIKE lower(f_unaccent(${school})))`
      : Prisma.empty;
    const orgSql = org
      ? Prisma.sql`AND EXISTS (SELECT 1 FROM user_employment e WHERE e.user_id = u.user_id AND lower(f_unaccent(e.organisation_name)) LIKE lower(f_unaccent(${org})))`
      : Prisma.empty;
    const citySql = city ? Prisma.sql`AND lower(f_unaccent(coalesce(u.location, ''))) LIKE lower(f_unaccent(${city}))` : Prisma.empty;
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
      ? Prisma.sql`OR lower(u.username) LIKE ${handleLike} ${fuzzy}`
      : Prisma.sql`OR (u.date_of_birth IS NOT NULL AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years') AND (lower(u.username) LIKE ${handleLike} ${fuzzy}))`;
    const rankUsername = viewerId === null
      ? Prisma.sql`OR lower(u.username) LIKE ${handlePrefix}`
      : Prisma.sql`OR (u.date_of_birth IS NOT NULL AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years') AND lower(u.username) LIKE ${handlePrefix})`;
    const rankUsernameEq = viewerId === null
      ? Prisma.sql`lower(u.username) = ${handle}`
      : Prisma.sql`(u.date_of_birth IS NOT NULL AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years') AND lower(u.username) = ${handle})`;

    // Network proximity CTEs (bounded, reused from suggestions.query.ts). Never applied to minors.
    const proximityCtes = viewerId
      ? Prisma.sql`
        me AS (
          SELECT user_id, institution_id,
                 NULLIF(lower(f_unaccent(btrim(split_part(coalesce(location, ''), ',', 1)))), '') AS city
          FROM users WHERE user_id = ${viewerId}::uuid
        ),
        my_schools AS (
          SELECT institution_id FROM me WHERE institution_id IS NOT NULL
          UNION
          SELECT institution_id FROM user_education WHERE user_id = ${viewerId}::uuid AND institution_id IS NOT NULL
        ),
        my_orgs AS (
          SELECT organization_id FROM user_employment WHERE user_id = ${viewerId}::uuid AND organization_id IS NOT NULL
        ),
        friends AS (
          SELECT CASE WHEN requester_id = ${viewerId}::uuid THEN addressee_id ELSE requester_id END AS other_id
          FROM user_connections
          WHERE status = 'accepted' AND (requester_id = ${viewerId}::uuid OR addressee_id = ${viewerId}::uuid)
          LIMIT 500
        ),`
      : Prisma.empty;

    const proximityExpr = viewerId
      ? Prisma.sql`CASE
          WHEN u.date_of_birth IS NULL OR u.date_of_birth > (CURRENT_DATE - INTERVAL '18 years') THEN 0
          ELSE (
            (CASE WHEN u.user_id IN (SELECT other_id FROM friends) THEN 400 ELSE 0 END) +
            (CASE WHEN EXISTS (
              SELECT 1 FROM user_connections mc
               WHERE mc.status = 'accepted'
                 AND ((mc.requester_id = u.user_id AND mc.addressee_id IN (SELECT other_id FROM friends))
                   OR (mc.addressee_id = u.user_id AND mc.requester_id IN (SELECT other_id FROM friends)))
            ) THEN 200 ELSE 0 END) +
            (CASE WHEN (u.institution_id IN (SELECT institution_id FROM my_schools)
                     OR EXISTS (SELECT 1 FROM user_education ue WHERE ue.user_id = u.user_id AND ue.institution_id IN (SELECT institution_id FROM my_schools))
                     OR EXISTS (SELECT 1 FROM user_employment um WHERE um.user_id = u.user_id AND um.organization_id IN (SELECT organization_id FROM my_orgs)))
                  THEN 100 ELSE 0 END) +
            (CASE WHEN (SELECT city FROM me) IS NOT NULL
                   AND NULLIF(lower(f_unaccent(btrim(split_part(coalesce(u.location, ''), ',', 1)))), '') = (SELECT city FROM me)
                  THEN 30 ELSE 0 END)
          )
        END`
      : Prisma.sql`0`;

    const rows = await this.prisma.$queryRaw<
      {
        user_id: string;
        full_name: string;
        username: string;
        avatar_url: string | null;
        location: string | null;
        account_role: string[];
        verification_badge: boolean;
        rank: number;
        proximity: number;
        sim_bucket: number;
        lname: string;
      }[]
    >(Prisma.sql`
      WITH ${proximityCtes}
      candidates AS MATERIALIZED (
        SELECT u.user_id, u.full_name, u.username, u.avatar_url, u.location, u.account_role, u.verification_badge,
               u.date_of_birth, u.institution_id,
               CASE WHEN ${rankUsernameEq} THEN 0
                    WHEN lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent(${p.prefix})) ${rankUsername} THEN 1
                    WHEN lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent(${p.like})) ${usernameMatch} THEN 2
                    ELSE 3 END AS rank,
               round(similarity(lower(f_unaccent(u.full_name)), lower(f_unaccent(${p.text}))) * 1000)::int AS sim_bucket,
               lower(f_unaccent(u.full_name)) AS lname
        FROM users u
        WHERE u.deleted_at IS NULL AND u.account_type = 'individual' AND u.account_state = 'active'
          AND u.visibility = 'public' AND u.allow_alert_matching
          ${selfSql}
          ${signedOutMinorSql}
          AND (lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent(${p.like})) ${usernameMatch})
          ${blockSql}
          ${schoolSql} ${orgSql} ${citySql}
        ORDER BY rank ASC, sim_bucket DESC, lname ASC, u.user_id ASC
        LIMIT 500
      ),
      ranked AS (
        SELECT u.user_id, u.full_name, u.username, u.avatar_url, u.location, u.account_role, u.verification_badge,
               u.rank,
               (${proximityExpr})::int AS proximity,
               u.sim_bucket,
               u.lname
        FROM candidates u
      )
      SELECT * FROM ranked t
      WHERE true ${after}
      ORDER BY t.rank ASC, t.proximity DESC, t.sim_bucket DESC, t.lname ASC, t.user_id ASC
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
        verified: r.verification_badge,
      })),
      nextCursor: rows.length > take && last ? encode([last.rank, last.proximity, last.sim_bucket, last.lname, last.user_id]) : null,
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
               CASE WHEN lower(f_unaccent(o.legal_name)) LIKE lower(f_unaccent(${p.prefix})) THEN 0 ELSE 1 END AS rank,
               lower(f_unaccent(o.legal_name)) AS lname
          FROM organizations o
         WHERE o.deleted_at IS NULL AND o.status = 'approved' AND o.slug IS NOT NULL
           AND lower(f_unaccent(o.legal_name)) LIKE lower(f_unaccent(${p.like}))
        UNION ALL
        SELECT i.institution_id, 'institution', i.name, i.slug, i.logo_url, i.city, i.verified,
               CASE WHEN lower(f_unaccent(i.name)) LIKE lower(f_unaccent(${p.prefix})) THEN 0 ELSE 1 END,
               lower(f_unaccent(i.name))
          FROM institutions i
         WHERE i.deleted_at IS NULL AND i.status = 'approved' AND i.slug IS NOT NULL
           AND lower(f_unaccent(i.name)) LIKE lower(f_unaccent(${p.like}))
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
    const c = decode(cursor, 4);
    if (
      c &&
      (!/^-?\d+$/.test(c[0]!) ||
        Number.isNaN(Date.parse(c[1]!)) ||
        !UUID.test(c[2]!) ||
        Number.isNaN(Date.parse(c[3]!)))
    ) {
      throw invalid();
    }
    if (p.text.length < POST_SEARCH_MIN_CHARS) return { items: [], nextCursor: null };
    const tsq = buildPrefixTsQuery(p.text);
    if (!tsq) return { items: [], nextCursor: null };

    const snap = c ? new Date(c[3]!) : new Date();
    const after = c
      ? Prisma.sql`AND (t.rank_bucket, t.published_at, t.id) < (${Number(c[0])}::int, ${new Date(c[1]!)}, ${c[2]!}::uuid)`
      : Prisma.empty;
    type Row = {
      id: string;
      post_type: string;
      title: string | null;
      body: string | null;
      published_at: Date;
      author_name: string;
      author_avatar: string | null;
      author_username: string | null;
      rank_bucket: number;
    };
    const visible = visiblePostSql(await viewerScope(this.prisma, viewerId), Prisma.sql);
    const blockSql = viewerId
      ? Prisma.sql`AND NOT EXISTS (
          SELECT 1 FROM user_connections b
           WHERE b.status = 'blocked'
             AND ((b.requester_id = p.author_id AND b.addressee_id = ${viewerId}::uuid)
               OR (b.requester_id = ${viewerId}::uuid AND b.addressee_id = p.author_id)))`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<Row[]>(Prisma.sql`
      WITH candidates AS MATERIALIZED (
        (
          SELECT p.id
          FROM posts p
          WHERE p.status = 'published'
            AND p.deleted_at IS NULL
            AND p.search_tsv @@ to_tsquery('iihub_english', ${tsq})
          ORDER BY p.published_at DESC, p.id DESC
          LIMIT 1000
        )
        UNION
        (
          SELECT p.id
          FROM posts p
          WHERE p.status = 'published'
            AND p.deleted_at IS NULL
            AND lower(f_unaccent(p.title)) LIKE lower(f_unaccent(${p.like}))
          ORDER BY p.published_at DESC, p.id DESC
          LIMIT 1000
        )
        UNION
        (
          SELECT p.id
          FROM users a
          JOIN posts p ON p.author_id = a.user_id
          WHERE a.deleted_at IS NULL
            AND a.account_state = 'active'
            AND to_tsvector('iihub_simple', coalesce(a.full_name, '')) @@ to_tsquery('iihub_simple', ${tsq})
            AND p.status = 'published'
            AND p.deleted_at IS NULL
          ORDER BY p.published_at DESC, p.id DESC
          LIMIT 1000
        )
      ),
      t AS (
        SELECT p.id,
               p.post_type,
               p.title,
               left(p.body, 240) AS body,
               p.published_at,
               a.full_name AS author_name,
               a.avatar_url AS author_avatar,
               a.username AS author_username,
               round((
                 ts_rank_cd(
                   p.search_tsv || setweight(to_tsvector('iihub_simple', coalesce(a.full_name, '')), 'C'),
                   to_tsquery('iihub_english', ${tsq})
                 ) * 1.0
                 + similarity(lower(f_unaccent(coalesce(p.title, ''))), lower(f_unaccent(${p.text}))) * 0.5
                 + (1.0 / (1.0 + GREATEST(0.0, EXTRACT(EPOCH FROM (${snap}::timestamptz - p.published_at)) / 86400.0) / 30.0)) * 0.25
                 + CASE WHEN a.verification_badge THEN 0.05 ELSE 0.0 END
               ) * 1000)::int AS rank_bucket
          FROM candidates c
          JOIN posts p ON p.id = c.id
          JOIN users a ON a.user_id = p.author_id
         WHERE p.status = 'published'
           AND p.deleted_at IS NULL
           AND a.deleted_at IS NULL
           AND a.account_state = 'active'
           AND ${visible}
           ${blockSql}
      )
      SELECT * FROM t
      WHERE true ${after}
      ORDER BY t.rank_bucket DESC, t.published_at DESC, t.id DESC
      LIMIT ${take + 1}
    `);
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
      nextCursor: rows.length > take && last ? encode([last.rank_bucket, last.published_at.toISOString(), last.id, snap.toISOString()]) : null,
    };
  }
}
