import { BadRequestException, Injectable } from '@nestjs/common';

import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const SEARCH_MIN_CHARS = 2;
export const SEARCH_MAX_CHARS = 80;
export const SEARCH_MAX_PAGE = 30;
export const SUGGEST_PER_KIND = 4;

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

/**
 * Search (Sprint 6): people, posts and organisations, behind this one class so
 * the engine can change (Typesense is the later option) without touching the
 * controller or the web.
 *
 * Who can be found:
 *  - People: an active individual with a public profile who allows
 *    suggestions, never a person in a block with you, never yourself.
 *  - Posts: published and not deleted (the feed's rule), minus authors in a
 *    block with you. Matched on the title.
 *  - Organisations: approved organisations and institutions that have a page.
 * Every list is keyset-paged on a stable order with a hard page cap, and the
 * "contains" match uses the trigram indexes from the search migration.
 */
@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async suggest(viewerId: string, q: string) {
    const p = likePattern(q);
    const [people, orgs, posts] = await Promise.all([
      this.people(viewerId, p, {}, null, SUGGEST_PER_KIND),
      this.orgs(p, null, SUGGEST_PER_KIND),
      this.posts(viewerId, p, null, SUGGEST_PER_KIND),
    ]);
    return { people: people.items, orgs: orgs.items, posts: posts.items };
  }

  async search(viewerId: string, q: string, kind: SearchKind, filters: SearchFilters, cursor: string | undefined, limit = 15) {
    const p = likePattern(q);
    const take = Math.min(Math.max(limit, 1), SEARCH_MAX_PAGE);
    if (kind === 'people') return this.people(viewerId, p, filters, cursor, take);
    if (kind === 'orgs') return this.orgs(p, cursor, take);
    return this.posts(viewerId, p, cursor, take);
  }

  // --- people ----------------------------------------------------------------

  private async people(
    viewerId: string,
    p: Pattern,
    filters: SearchFilters,
    cursor: string | null | undefined,
    take: number,
  ): Promise<Page<Record<string, unknown>>> {
    const c = decode(cursor, 3);
    if (c && (!/^[01]$/.test(c[0]!) || !UUID.test(c[2]!))) throw invalid();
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

    const rows = await this.prisma.$queryRaw<
      { user_id: string; full_name: string; username: string; avatar_url: string | null; location: string | null; account_role: string[]; rank: number; lname: string }[]
    >(Prisma.sql`
      SELECT * FROM (
        SELECT u.user_id, u.full_name, u.username, u.avatar_url, u.location, u.account_role,
               CASE WHEN lower(u.full_name) LIKE ${p.prefix} OR u.username LIKE ${p.prefix} THEN 0 ELSE 1 END AS rank,
               lower(u.full_name) AS lname
        FROM users u
        WHERE u.deleted_at IS NULL AND u.account_type = 'individual' AND u.account_state = 'active'
          AND u.visibility = 'public' AND u.allow_alert_matching
          AND u.user_id <> ${viewerId}::uuid
          AND (lower(u.full_name) LIKE ${p.like} OR u.username LIKE ${p.like})
          AND NOT EXISTS (
            SELECT 1 FROM user_connections b
             WHERE b.status = 'blocked'
               AND ((b.requester_id = u.user_id AND b.addressee_id = ${viewerId}::uuid)
                 OR (b.requester_id = ${viewerId}::uuid AND b.addressee_id = u.user_id)))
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
      })),
      nextCursor: rows.length > take && last ? encode([last.rank, last.lname, last.user_id]) : null,
    };
  }

  // --- organisations and institutions ------------------------------------------

  private async orgs(p: Pattern, cursor: string | null | undefined, take: number): Promise<Page<Record<string, unknown>>> {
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

  private async posts(viewerId: string, p: Pattern, cursor: string | null | undefined, take: number): Promise<Page<Record<string, unknown>>> {
    const c = decode(cursor, 2);
    if (c && (Number.isNaN(Date.parse(c[0]!)) || !UUID.test(c[1]!))) throw invalid();
    const after = c ? Prisma.sql`AND (p.published_at, p.id) < (${new Date(c[0]!)}, ${c[1]!}::uuid)` : Prisma.empty;
    const rows = await this.prisma.$queryRaw<
      { id: string; post_type: string; title: string | null; body: string | null; published_at: Date; author_name: string; author_avatar: string | null }[]
    >(Prisma.sql`
      SELECT p.id, p.post_type, p.title, left(p.body, 240) AS body, p.published_at,
             a.full_name AS author_name, a.avatar_url AS author_avatar
        FROM posts p
        JOIN users a ON a.user_id = p.author_id
       WHERE p.status = 'published' AND p.deleted_at IS NULL
         AND lower(p.title) LIKE ${p.like}
         AND NOT EXISTS (
           SELECT 1 FROM user_connections b
            WHERE b.status = 'blocked'
              AND ((b.requester_id = p.author_id AND b.addressee_id = ${viewerId}::uuid)
                OR (b.requester_id = ${viewerId}::uuid AND b.addressee_id = p.author_id)))
         ${after}
       ORDER BY p.published_at DESC, p.id DESC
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
        author: { displayName: r.author_name, avatarUrl: r.author_avatar },
      })),
      nextCursor: rows.length > take && last ? encode([last.published_at.toISOString(), last.id]) : null,
    };
  }
}
