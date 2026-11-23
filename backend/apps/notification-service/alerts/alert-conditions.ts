import { BadRequestException } from '@nestjs/common';

import { ACCOUNT_ROLES } from '../../identity-service/auth/registration/registration.constants';
import { POST_TYPES } from '../../feed-service/posts/post-types.constants';
import { citiesWithin, coordsFor, distanceKm, knownCity, stateOf } from './places';

/**
 * What a custom alert can look at. Every condition is optional, all of them
 * must hold (AND), and each list means "any of these". Only information that
 * is already public is used: the post itself, and the author's profile when
 * the author's profile is public.
 *
 *   school     the author studied at one of these institutions (or "my school")
 *   org        the author works at one of these organisations
 *   place      where the POST is (its own location or venue), by city or state; when the
 *              post names no place, the author's public city stands in
 *   following  the post is by an organisation or institution the person follows
 *   city       the author's city (the first part of their location)
 *   roles      the author's personas (student, mentor, ...)
 *   skills     the author lists one of these skills
 *   postTypes  the post is one of these types
 *   tags       the post carries one of these tags
 *   keywords   the title or the start of the text contains ANY of these words
 *   keywordsAll the title or the start of the text contains ALL of these words
 */
export interface AlertConditions {
  school?: { me?: boolean; ids?: string[] };
  org?: { ids: string[] };
  place?: { cities?: string[]; states?: string[] };
  /** Radius: posts whose place is within withinKm of the named city centre (B.3). */
  near?: { city: string; withinKm: number };
  following?: true;
  city?: { me?: boolean; names?: string[] };
  roles?: string[];
  skills?: string[];
  postTypes?: string[];
  tags?: string[];
  keywords?: string[];
  keywordsAll?: string[];
}

export const MAX_ITEMS = 10;
export const MAX_TEXT = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WORD = /^[\p{L}\p{N}]{3,30}$/u;
const KNOWN = new Set(['school', 'org', 'place', 'near', 'following', 'city', 'roles', 'skills', 'postTypes', 'tags', 'keywords', 'keywordsAll']);
export const NEAR_MAX_KM = 500;
const POST_TYPE_IDS = new Set<string>(POST_TYPES.map((t) => t.id));

/** The first part of a location: "Chennai, Tamil Nadu" -> "chennai". */
export function cityOf(location: string | null | undefined): string | null {
  const first = (location ?? '').split(',')[0]?.trim().toLowerCase();
  return first ? first : null;
}

function list(value: unknown, field: string, each: (v: string) => string): string[] {
  if (!Array.isArray(value)) throw new BadRequestException(`${field} must be a list`);
  if (value.length > MAX_ITEMS) throw new BadRequestException(`${field} can have at most ${MAX_ITEMS} entries`);
  const out = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== 'string') throw new BadRequestException(`${field} must contain text only`);
    const text = raw.trim();
    if (!text || text.length > MAX_TEXT) throw new BadRequestException(`${field}: each entry must be 1 to ${MAX_TEXT} characters`);
    out.add(each(text));
  }
  return [...out];
}

/** Checks untrusted input and returns the conditions in their stored shape (lower-cased, de-duplicated, capped). */
export function parseConditions(raw: unknown): AlertConditions {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new BadRequestException('conditions must be an object');
  }
  const input = raw as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!KNOWN.has(key)) throw new BadRequestException(`Unknown condition: ${key}`);
  }

  const out: AlertConditions = {};

  if (input.school !== undefined) {
    const s = input.school as { me?: unknown; ids?: unknown };
    const ids = s.ids === undefined ? [] : list(s.ids, 'school', (v) => {
      if (!UUID.test(v)) throw new BadRequestException('school: each entry must be an institution id');
      return v.toLowerCase();
    });
    if (s.me !== undefined && typeof s.me !== 'boolean') throw new BadRequestException('school.me must be true or false');
    if (!s.me && ids.length === 0) throw new BadRequestException('school needs "my school" or at least one institution');
    out.school = { ...(s.me ? { me: true } : {}), ...(ids.length ? { ids } : {}) };
  }

  if (input.org !== undefined) {
    const o = input.org as { ids?: unknown };
    const ids = list(o.ids ?? [], 'org', (v) => {
      if (!UUID.test(v)) throw new BadRequestException('org: each entry must be an organisation id');
      return v.toLowerCase();
    });
    if (ids.length === 0) throw new BadRequestException('org needs at least one organisation');
    out.org = { ids };
  }

  if (input.place !== undefined) {
    const p = input.place as { cities?: unknown; states?: unknown };
    if (typeof p !== 'object' || p === null) throw new BadRequestException('place must be an object');
    const cities = p.cities === undefined ? [] : list(p.cities, 'place cities', (v) => {
      const name = v.split(',')[0]!.trim().toLowerCase();
      return knownCity(name)?.city ?? name;
    });
    const states = p.states === undefined ? [] : list(p.states, 'place states', (v) => {
      const state = stateOf(v);
      if (!state) throw new BadRequestException(`place: ${v} is not a state or union territory we know`);
      return state;
    });
    if (cities.length === 0 && states.length === 0) throw new BadRequestException('place needs at least one city or state');
    out.place = { ...(cities.length ? { cities } : {}), ...(states.length ? { states } : {}) };
  }

  if (input.near !== undefined) {
    const n = input.near as { city?: unknown; withinKm?: unknown };
    if (typeof n !== 'object' || n === null) throw new BadRequestException('near must be an object');
    if (typeof n.city !== 'string' || !n.city.trim()) throw new BadRequestException('near needs a city');
    const cityRaw = n.city.split(',')[0]!.trim().toLowerCase();
    const city = knownCity(cityRaw)?.city ?? cityRaw;
    if (!coordsFor(city)) throw new BadRequestException('near: we do not know that city yet');
    const withinKm = typeof n.withinKm === 'number' ? n.withinKm : Number(n.withinKm);
    if (!Number.isFinite(withinKm) || withinKm < 1 || withinKm > NEAR_MAX_KM) {
      throw new BadRequestException(`near: withinKm must be 1 to ${NEAR_MAX_KM}`);
    }
    out.near = { city, withinKm };
  }

  if (input.following !== undefined) {
    if (input.following !== true) throw new BadRequestException('following must be true');
    out.following = true;
  }

  if (input.city !== undefined) {
    const c = input.city as { me?: unknown; names?: unknown };
    const names = c.names === undefined ? [] : list(c.names, 'city', (v) => v.split(',')[0]!.trim().toLowerCase());
    if (c.me !== undefined && typeof c.me !== 'boolean') throw new BadRequestException('city.me must be true or false');
    if (!c.me && names.length === 0) throw new BadRequestException('city needs "my city" or at least one city');
    out.city = { ...(c.me ? { me: true } : {}), ...(names.length ? { names } : {}) };
  }

  if (input.roles !== undefined) {
    out.roles = list(input.roles, 'roles', (v) => {
      const role = v.toLowerCase();
      if (!(ACCOUNT_ROLES as readonly string[]).includes(role)) throw new BadRequestException(`roles: unknown role ${v}`);
      return role;
    });
  }
  if (input.skills !== undefined) out.skills = list(input.skills, 'skills', (v) => v.toLowerCase());
  if (input.postTypes !== undefined) {
    out.postTypes = list(input.postTypes, 'postTypes', (v) => {
      if (!POST_TYPE_IDS.has(v)) throw new BadRequestException(`postTypes: unknown type ${v}`);
      return v;
    });
  }
  if (input.tags !== undefined) out.tags = list(input.tags, 'tags', (v) => v.toLowerCase().replace(/^#/, ''));
  if (input.keywords !== undefined) {
    out.keywords = list(input.keywords, 'keywords', (v) => {
      const word = v.toLowerCase();
      if (!WORD.test(word)) throw new BadRequestException('keywords: each must be one word of 3 to 30 letters or digits');
      return word;
    });
  }

  if (input.keywordsAll !== undefined) {
    out.keywordsAll = list(input.keywordsAll, 'keywordsAll', (v) => {
      const word = v.toLowerCase();
      if (!WORD.test(word)) throw new BadRequestException('keywordsAll: each must be one word of 3 to 30 letters or digits');
      return word;
    });
  }

  for (const key of Object.keys(out) as (keyof AlertConditions)[]) {
    const v = out[key];
    if (Array.isArray(v) && v.length === 0) delete out[key];
  }
  if (Object.keys(out).length === 0) throw new BadRequestException('Add at least one condition');
  return out;
}

export interface Anchor {
  facet: 'school' | 'org' | 'tag' | 'keyword' | 'skill' | 'pcity' | 'pstate' | 'follow' | 'city' | 'role' | 'type' | 'near';
  value: string;
}

/**
 * The one condition a rule is looked up by. The most selective kind wins
 * (a school beats a post type), so a post only has to be compared with the
 * few rules that share its school, organisation, tag or word, not with every
 * rule. The other conditions are checked on those candidates.
 */
export function anchorsFor(c: AlertConditions): Anchor[] {
  const pick = (facet: Anchor['facet'], values: readonly string[] | undefined): Anchor[] | null =>
    values && values.length ? values.map((value) => ({ facet, value })) : null;
  // Radius rules anchor as the near facet itself, expanded to city rows so a
  // post in any city inside the radius finds the rule (facetsOf emits pcity,
  // and the matcher also probes near directly — see below).
  const near = c.near
    ? [
        { facet: 'near' as const, value: c.near.city },
        ...citiesWithin(c.near.city, c.near.withinKm).slice(0, 64).map((city) => ({ facet: 'pcity' as const, value: city })),
      ]
    : null;
  return (
    pick('school', c.school?.ids) ??
    pick('org', c.org?.ids) ??
    pick('tag', c.tags) ??
    pick('keyword', c.keywords) ??
    pick('keyword', c.keywordsAll && c.keywordsAll.length ? [c.keywordsAll.reduce((a, b) => (b.length > a.length ? b : a))] : undefined) ??
    pick('skill', c.skills) ??
    near ??
    pick('pcity', c.place?.cities) ??
    pick('pstate', c.place?.states) ??
    (c.following ? [{ facet: 'follow' as const, value: '1' }] : null) ??
    pick('city', c.city?.names) ??
    pick('role', c.roles) ??
    pick('type', c.postTypes) ??
    []
  );
}

/** What is known about a published post and its author when it is matched. */
export interface PostFacts {
  postType: string;
  tags: ReadonlySet<string>;
  words: ReadonlySet<string>;
  /** Where the post is: its own location, else (only if the author's profile is public) the author's city. */
  place: { city: string | null; state: string | null; lat?: number; lng?: number };
  /** The post was made as an organisation or an institution page, which a person can follow. */
  byPage: boolean;
  author: {
    /** The author's profile is public; the profile conditions never match when it is not. */
    public: boolean;
    schoolIds: ReadonlySet<string>;
    orgIds: ReadonlySet<string>;
    city: string | null;
    roles: ReadonlySet<string>;
    skills: ReadonlySet<string>;
  };
}

/** The words of a title and the start of a text: lower-case, 3 to 30 letters or digits, at most 80. */
export function wordsOf(...texts: (string | null | undefined)[]): Set<string> {
  const out = new Set<string>();
  for (const text of texts) {
    for (const match of (text ?? '').toLowerCase().matchAll(/[\p{L}\p{N}]{3,30}/gu)) {
      out.add(match[0]);
      if (out.size >= 80) return out;
    }
  }
  return out;
}

const overlaps = (wanted: readonly string[], have: ReadonlySet<string>) => wanted.some((w) => have.has(w));

/** What is known about the person who owns the rule, beyond the rule itself. */
export interface RuleContext {
  /** The person follows the page that made the post. */
  follows: boolean;
}

/** True when the post satisfies every condition of the rule. */
export function matches(c: AlertConditions, post: PostFacts, ctx: RuleContext = { follows: false }): boolean {
  const profile = c.school || c.org || c.city || c.roles || c.skills;
  if (profile && !post.author.public) return false;

  if (c.school && !overlaps(c.school.ids ?? [], post.author.schoolIds)) return false;
  if (c.org && !overlaps(c.org.ids, post.author.orgIds)) return false;
  if (c.city && !(post.author.city !== null && (c.city.names ?? []).includes(post.author.city))) return false;
  if (c.place) {
    const inCity = post.place.city !== null && (c.place.cities ?? []).includes(post.place.city);
    const inState = post.place.state !== null && (c.place.states ?? []).includes(post.place.state);
    if (!inCity && !inState) return false;
  }
  if (c.near) {
    const centre = coordsFor(c.near.city);
    if (!centre || post.place.lat === undefined || post.place.lng === undefined) return false;
    if (distanceKm(centre, { lat: post.place.lat, lng: post.place.lng }) > c.near.withinKm) return false;
  }
  if (c.following && !(post.byPage && ctx.follows)) return false;
  if (c.roles && !overlaps(c.roles, post.author.roles)) return false;
  if (c.skills && !overlaps(c.skills, post.author.skills)) return false;
  if (c.postTypes && !c.postTypes.includes(post.postType)) return false;
  if (c.tags && !overlaps(c.tags, post.tags)) return false;
  if (c.keywords && !overlaps(c.keywords, post.words)) return false;
  if (c.keywordsAll && !c.keywordsAll.every((w) => post.words.has(w))) return false;
  return true;
}

/** The facets of a post, in the same shape as anchors, for finding candidate rules. */
export function facetsOf(post: PostFacts): Anchor[] {
  const out: Anchor[] = [{ facet: 'type', value: post.postType }];
  if (post.place.city) out.push({ facet: 'pcity', value: post.place.city });
  // Radius: emit a near probe per plausible centre is too broad; instead, the
  // anchor expansion (anchorsFor) puts pcity rows for in-radius cities, and
  // matches() does the exact distance check. Also emit near for the post's own city.
  if (post.place.city) out.push({ facet: 'near', value: post.place.city });
  if (post.place.state) out.push({ facet: 'pstate', value: post.place.state });
  if (post.byPage) out.push({ facet: 'follow', value: '1' });
  for (const v of post.tags) out.push({ facet: 'tag', value: v });
  for (const v of post.words) out.push({ facet: 'keyword', value: v });
  if (post.author.public) {
    for (const v of post.author.schoolIds) out.push({ facet: 'school', value: v });
    for (const v of post.author.orgIds) out.push({ facet: 'org', value: v });
    for (const v of post.author.skills) out.push({ facet: 'skill', value: v });
    for (const v of post.author.roles) out.push({ facet: 'role', value: v });
    if (post.author.city) out.push({ facet: 'city', value: post.author.city });
  }
  return out;
}
