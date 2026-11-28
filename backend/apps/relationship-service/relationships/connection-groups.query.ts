import { BadRequestException } from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import type { PrismaService } from '../../../libs/database/postgres/prisma.service';

/**
 * The Connections tab of My Network, grouped by what the viewer SHARES with
 * each connection: the same college or institute, school, diploma institution
 * or employer (current or previous).
 *
 * Rules (approved 27 Nov 2026):
 *  - A group is always one of the viewer's own places. A place only the
 *    connection has never makes a group, so nothing is revealed that the two
 *    do not share. (A connection sees the whole profile anyway: profileView().)
 *  - Categories by qualification level: school and higher_secondary are
 *    'school'; bachelor, master and phd are 'college'; diploma is
 *    'other_education'. Every employment entry is 'work'; no end year means
 *    current. Education has no current/previous: a missing end year is
 *    often just a missing end year.
 *  - Same place: both linked -> the same id; otherwise the same name after
 *    normalisePlaceName (case, spaces, punctuation). No fuzzy matching:
 *    "SRMIST" and "SRM Institute of Science and Technology" stay apart.
 *  - Only entries the person confirmed (review_state 'active').
 *  - One connection row per pair, always: grouping is computed on read, and a
 *    person may sit in several groups. Counts are distinct people; category
 *    and group counts overlap and are never added up.
 *
 * Cost: everything starts from the viewer's own accepted connections (indexed
 * by requester/addressee and status) and their entries (indexed by user_id),
 * so the work grows with one person's network, never with the whole table.
 */

export const CONNECTION_CATEGORIES = ['college', 'school', 'other_education', 'work', 'none'] as const;
/** 'none': connections that share no place with the viewer ("Other connections"). */
export type ConnectionCategory = (typeof CONNECTION_CATEGORIES)[number];
export type PlaceCategory = Exclude<ConnectionCategory, 'none'>;
export type ConnectionSort = 'recent' | 'name';

/** The longest search text. */
export const CONNECTION_SEARCH_MAX = 100;
/** The most groups one summary returns per category (largest first). */
export const GROUP_LIMIT = 100;

/** Same rule as the SQL below: lower case, punctuation and runs of spaces to one space, trimmed. */
export function normalisePlaceName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The category of an education entry, from its qualification level; null leaves it out. */
export function educationCategory(level: string): PlaceCategory | null {
  if (level === 'school' || level === 'higher_secondary') return 'school';
  if (level === 'bachelor' || level === 'master' || level === 'phd') return 'college';
  if (level === 'diploma') return 'other_education';
  return null;
}

const NORM = (column: string) =>
  Prisma.raw(`lower(btrim(regexp_replace(regexp_replace(${column}, '[[:punct:]]+', ' ', 'g'), '[[:space:]]+', ' ', 'g')))`);

/** A place the viewer shares with one connection. */
export interface SharedPlace {
  category: PlaceCategory;
  /** The group this place belongs to (stable while the viewer's entry is unchanged). */
  group: string;
  /** The viewer's own name for the place. */
  name: string;
  /** Work only: the connection works there now (no end year). Null for education. */
  current: boolean | null;
  /** The connection's years there, when given. */
  startYear: number | null;
  endYear: number | null;
}

export interface ConnectionRow {
  connectionId: string;
  userId: string;
  since: Date;
  shared: SharedPlace[];
}

export interface ConnectionGroup {
  category: PlaceCategory;
  group: string;
  name: string;
  /** Distinct connections in this group (matching the search, if any). */
  count: number;
}

export interface ConnectionSummary {
  /** Every connection once (matching the search, if any). */
  total: number;
  /** Distinct connections per category; overlapping, never a sum of the total. */
  categories: Record<ConnectionCategory, number>;
  groups: ConnectionGroup[];
}

/** Escapes LIKE wildcards so a search is always literal text. */
function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * The shared CTEs: `conn` (the viewer's accepted connections, after the
 * search), `places` (active entries of the viewer and those connections,
 * categorised), `mine` (the viewer's places, one per group) and `shared`
 * (connection x group, at most once each).
 */
function base(userId: string, q?: string): Prisma.Sql {
  const search = q?.trim()
    ? Prisma.sql`
        AND (
          u.full_name ILIKE ${likePattern(q.trim())}
          OR u.username ILIKE ${likePattern(q.trim())}
          OR EXISTS (SELECT 1 FROM user_education se
                     WHERE se.user_id = u.user_id AND se.review_state = 'active'
                       AND se.institution_name ILIKE ${likePattern(q.trim())})
          OR EXISTS (SELECT 1 FROM user_employment sw
                     WHERE sw.user_id = u.user_id AND sw.review_state = 'active'
                       AND sw.organisation_name ILIKE ${likePattern(q.trim())})
        )`
    : Prisma.empty;
  return Prisma.sql`
    WITH conn AS (
      -- Milliseconds, like the JS Date in a cursor, so a page never skips or repeats a row.
      SELECT c.id, date_trunc('milliseconds', c.updated_at) AS updated_at, u.user_id AS other_id, lower(u.full_name) AS name_key
      FROM user_connections c
      JOIN users u ON u.user_id = CASE WHEN c.requester_id = ${userId}::uuid THEN c.addressee_id ELSE c.requester_id END
      WHERE c.status = 'accepted'
        AND (c.requester_id = ${userId}::uuid OR c.addressee_id = ${userId}::uuid)
        ${search}
    ),
    places AS (
      SELECT e.user_id,
             CASE WHEN e.qualification_level IN ('school', 'higher_secondary') THEN 'school'
                  WHEN e.qualification_level IN ('bachelor', 'master', 'phd') THEN 'college'
                  WHEN e.qualification_level = 'diploma' THEN 'other_education' END AS category,
             e.institution_id AS place_id, e.institution_name AS name, ${NORM('e.institution_name')} AS norm_name,
             e.start_year, e.end_year, NULL::boolean AS current
      FROM user_education e
      WHERE e.review_state = 'active'
        AND (e.user_id = ${userId}::uuid OR e.user_id IN (SELECT other_id FROM conn))
      UNION ALL
      SELECT w.user_id, 'work', coalesce(w.organization_id, w.institution_id), w.organisation_name,
             ${NORM('w.organisation_name')}, w.start_year, w.end_year, (w.end_year IS NULL)
      FROM user_employment w
      WHERE w.review_state = 'active'
        AND (w.user_id = ${userId}::uuid OR w.user_id IN (SELECT other_id FROM conn))
    ),
    mine AS (
      SELECT DISTINCT ON (category, grp) category, grp, place_id, norm_name, name
      FROM (
        SELECT category, place_id, norm_name, name,
               category || ':' || CASE WHEN place_id IS NOT NULL THEN 'id:' || place_id::text ELSE 'name:' || norm_name END AS grp
        FROM places
        WHERE user_id = ${userId}::uuid AND category IS NOT NULL AND norm_name <> ''
      ) m
      ORDER BY category, grp, name
    ),
    shared AS (
      SELECT DISTINCT ON (conn.id, m.grp)
             conn.id AS connection_id, m.category, m.grp, m.name AS group_name,
             t.current, t.start_year, t.end_year
      FROM conn
      JOIN places t ON t.user_id = conn.other_id AND t.category IS NOT NULL
      JOIN mine m ON m.category = t.category
        AND (
          (m.place_id IS NOT NULL AND t.place_id IS NOT NULL AND m.place_id = t.place_id)
          OR ((m.place_id IS NULL OR t.place_id IS NULL) AND m.norm_name = t.norm_name)
        )
      ORDER BY conn.id, m.grp, t.current DESC NULLS LAST, t.end_year DESC NULLS FIRST
    )`;
}

interface SummaryRow {
  total: bigint;
  college: bigint;
  school: bigint;
  other_education: bigint;
  work: bigint;
  none: bigint;
}

interface GroupRow {
  category: PlaceCategory;
  grp: string;
  name: string;
  count: bigint;
}

/** The unique total, per-category counts and the groups (largest first), all after the search. */
export async function connectionSummary(prisma: PrismaService, userId: string, q?: string): Promise<ConnectionSummary> {
  const [counts] = await prisma.$queryRaw<SummaryRow[]>(Prisma.sql`
    ${base(userId, q)}
    SELECT
      (SELECT count(*) FROM conn) AS total,
      (SELECT count(DISTINCT connection_id) FROM shared WHERE category = 'college') AS college,
      (SELECT count(DISTINCT connection_id) FROM shared WHERE category = 'school') AS school,
      (SELECT count(DISTINCT connection_id) FROM shared WHERE category = 'other_education') AS other_education,
      (SELECT count(DISTINCT connection_id) FROM shared WHERE category = 'work') AS work,
      (SELECT count(*) FROM conn WHERE NOT EXISTS (SELECT 1 FROM shared s WHERE s.connection_id = conn.id)) AS none`);
  const groups = await prisma.$queryRaw<GroupRow[]>(Prisma.sql`
    ${base(userId, q)}
    SELECT category, grp, name, count
    FROM (
      SELECT category, grp, min(group_name) AS name, count(DISTINCT connection_id) AS count,
             row_number() OVER (PARTITION BY category ORDER BY count(DISTINCT connection_id) DESC, min(group_name), grp) AS rank
      FROM shared
      GROUP BY category, grp
    ) g
    WHERE rank <= ${GROUP_LIMIT}
    ORDER BY category, count DESC, name, grp`);
  return {
    total: Number(counts?.total ?? 0),
    categories: {
      college: Number(counts?.college ?? 0),
      school: Number(counts?.school ?? 0),
      other_education: Number(counts?.other_education ?? 0),
      work: Number(counts?.work ?? 0),
      none: Number(counts?.none ?? 0),
    },
    groups: groups.map((g) => ({ category: g.category, group: g.grp, name: g.name, count: Number(g.count) })),
  };
}

/* Keyset cursors: "recent" pages by (updated_at DESC, id DESC), "name" by (lower(full_name) ASC, id ASC). */

export function encodeConnectionCursor(sort: ConnectionSort, at: Date, name: string, id: string): string {
  const key = sort === 'name' ? name : at.toISOString();
  return Buffer.from(`${sort}|${key}|${id}`).toString('base64url');
}

export function decodeConnectionCursor(cursor: string, sort: ConnectionSort): { at: Date | null; name: string; id: string } {
  const text = Buffer.from(cursor, 'base64url').toString();
  const first = text.indexOf('|');
  const last = text.lastIndexOf('|');
  const kind = text.slice(0, first);
  const key = text.slice(first + 1, last);
  const id = text.slice(last + 1);
  if (kind !== sort || first === last || !/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('Invalid cursor');
  if (sort === 'name') return { at: null, name: key, id };
  const at = new Date(key);
  if (Number.isNaN(at.getTime())) throw new BadRequestException('Invalid cursor');
  return { at, name: '', id };
}

export interface ConnectionListOptions {
  category?: ConnectionCategory;
  group?: string;
  q?: string;
  sort?: ConnectionSort;
  cursor?: string;
  limit: number;
}

interface ListRow {
  id: string;
  other_id: string;
  updated_at: Date;
  name_key: string;
  shared: SharedPlace[] | null;
}

/** One page of connections: all, one category, one group, or "Other connections"; searched and sorted. */
export async function connectionPage(
  prisma: PrismaService,
  userId: string,
  options: ConnectionListOptions,
): Promise<{ items: ConnectionRow[]; nextCursor: string | null }> {
  const sort: ConnectionSort = options.sort === 'name' ? 'name' : 'recent';
  if (options.group && (!options.category || options.category === 'none')) {
    throw new BadRequestException('A group needs its category');
  }
  const category = options.category;
  const inCategory =
    category === 'none'
      ? Prisma.sql`AND NOT EXISTS (SELECT 1 FROM shared s WHERE s.connection_id = conn.id)`
      : category
        ? Prisma.sql`AND EXISTS (SELECT 1 FROM shared s WHERE s.connection_id = conn.id AND s.category = ${category}
                     ${options.group ? Prisma.sql`AND s.grp = ${options.group}` : Prisma.empty})`
        : Prisma.empty;
  const after = options.cursor ? decodeConnectionCursor(options.cursor, sort) : null;
  const keyset = !after
    ? Prisma.empty
    : sort === 'name'
      ? Prisma.sql`AND (conn.name_key > ${after.name} OR (conn.name_key = ${after.name} AND conn.id > ${after.id}::uuid))`
      : Prisma.sql`AND (conn.updated_at < ${after.at} OR (conn.updated_at = ${after.at} AND conn.id < ${after.id}::uuid))`;
  const order = sort === 'name' ? Prisma.sql`ORDER BY conn.name_key ASC, conn.id ASC` : Prisma.sql`ORDER BY conn.updated_at DESC, conn.id DESC`;

  const rows = await prisma.$queryRaw<ListRow[]>(Prisma.sql`
    ${base(userId, options.q)}
    SELECT conn.id, conn.other_id, conn.updated_at, conn.name_key,
           (SELECT json_agg(json_build_object(
                     'category', s.category, 'group', s.grp, 'name', s.group_name, 'current', s.current,
                     'startYear', s.start_year, 'endYear', s.end_year)
                   ORDER BY s.category, s.group_name)
            FROM shared s WHERE s.connection_id = conn.id) AS shared
    FROM conn
    WHERE TRUE ${inCategory} ${keyset}
    ${order}
    LIMIT ${options.limit + 1}`);

  const items = rows.slice(0, options.limit);
  const last = items[items.length - 1];
  return {
    items: items.map((r) => ({ connectionId: r.id, userId: r.other_id, since: r.updated_at, shared: r.shared ?? [] })),
    nextCursor: rows.length > options.limit && last ? encodeConnectionCursor(sort, last.updated_at, last.name_key, last.id) : null,
  };
}
