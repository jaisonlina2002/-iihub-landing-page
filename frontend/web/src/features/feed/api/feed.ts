import { API_BASE_URL, ApiError, apiClient, getErrorMessage } from '@/shared/api-client/client';
import { GENERIC_MESSAGE } from '@shared/api/user-message';
import { tagsOf, type PostDetails } from '@/features/post/api';
import { parseStats, type PostStats } from '@/features/feed/api/engagement';

/**
 * Feed of published posts (M2-5-PST-09). Every signed-in member sees every
 * published post from every account; drafts of nobody. Read-only: nothing in
 * this module changes a post.
 *
 * CONTRACT (docs/api/M2-5-PST-02-api-contract.md, "Feed"):
 *   GET /api/feed?limit=&offset=&domain=&type=
 *   200 { "posts": [{ "id", "postType", "accountType", "title", "excerpt",
 *                     "tags", "publishedAt", "author": { "displayName",
 *                     "avatarUrl", "logoUrl", "verified", "profile", "mine",
 *                     "details": { <text values> } }], "total" }
 *
 *   GET /api/feed?account=mine&limit=&cursor=      (one account's own posts)
 *   200 { "posts": [...], "nextCursor": string | null }   - no "total"
 *
 *   401 when the session has ended. limit>50 is capped server-side; a bad
 *   domain or type is a 400 and this module only ever sends catalog ids.
 *   account must be "mine"; a cursor only travels with account=mine.
 */

export const FEED_ROUTE = '/api/feed';

/** The four domain ids, in the same order the landing content lists them. */
export const FEED_DOMAIN_IDS = [
  'academic_research',
  'ventures_innovation',
  'talent_opportunities',
  'ecosystem_enablement',
] as const;

export type FeedDomainId = (typeof FEED_DOMAIN_IDS)[number];

export type FeedAccountType = 'individual' | 'organization' | 'institution';

/**
 * The author's public profile, embedded in the feed so the card's left
 * drawer opens straight into a full profile. Exactly as public as the
 * profile's visibility switch: an object when public, `null` when the
 * person set it to private/custom, absent for organisations/institutions
 * and on older servers. Never any contact data (email, phone).
 */
/** One row of the embedded public education, as saved in profile setup. */
export interface FeedEducationEntry {
  institutionName: string;
  qualificationLevel: string;
  degreeField: string | null;
  startYear: number | null;
  endYear: number | null;
  grade: string | null;
}

/** One row of the embedded public employment. */
export interface FeedExperienceEntry {
  organisationName: string;
  title: string;
  startYear: number | null;
  endYear: number | null;
}

/** One certification as the public profile carries it. */
export interface FeedCertificationEntry {
  name: string;
  issuer: string | null;
  year: number | null;
}

export interface FeedAuthorProfile {
  /** The author's account id, for the public cover endpoint. */
  id: string;
  username: string | null;
  bio: string | null;
  location: string | null;
  skills: string[];
  portfolioUrl: string | null;
  /** Step-3 profile links, e.g. { linkedin: "https://..." }. */
  socialLinks: Record<string, string>;
  /** The personas picked in profile setup — the "role" on the drawer. */
  roles: string[];
  institution: string | null;
  verified: boolean;
  /** The public half of their profile, as embedded by the feed. */
  education: FeedEducationEntry[];
  experience: FeedExperienceEntry[];
  certifications: FeedCertificationEntry[];
}

/** One published post as the feed promises it. No email, phone or account ids. */
export interface FeedPost {
  id: string;
  postType: string;
  accountType: FeedAccountType;
  title: string | null;
  /** Body shortened for the list; the full body only comes from the detail. */
  excerpt: string | null;
  /** Tags as saved; read through tagsOf(), which handles both saved shapes. */
  tags: string[] | string | null;
  publishedAt: string;
  author: {
    displayName: string;
    /** A person's picture; null for an organisation/institution. */
    avatarUrl: string | null;
    /** The person's handle, so the name can open their profile. Null for an organisation. */
    username: string | null;
    /** Public profile block (object), private (`null`), or absent (older server / organisation). */
    profile?: FeedAuthorProfile | null;
    /** An organisation's / institution's logo; always null for a person. */
    logoUrl: string | null;
    /**
     * True only when the platform verified the organisation/institution
     * (the work-email domain approval). The verified tick is drawn from this
     * alone — never from the account type, because unverified bodies exist.
     */
    verified: boolean;
  };
  /**
   * The type-specific fields the author filled in, as text. Which key means
   * what comes from the post schema (lib/posts/post-schema.ts). Always an
   * object: an older server that sends none gives an empty one.
   */
  details: Record<string, string>;
  /** Likes, comments and reshares, and what this reader did. */
  stats: PostStats;
  /** How many files are attached (older servers send none). */
  attachmentCount?: number;
  /** The attachment to show as the card's picture (a clean PNG or JPG), or null. */
  coverId?: string | null;
  /**
   * The attachments themselves, metadata and scan status only — the card
   * draws pictures from the clean images and file cards from the documents.
   * Absent on older servers, where the card falls back to `coverId` and
   * `attachmentCount`; junk inside the list is dropped, never guessed.
   */
  attachments?: FeedAttachment[];
  /**
   * The post's pictures in the author's order (at most 5): re-encoded display
   * sizes on the media host, with caption and alt text. Absent on older
   * servers; then the card draws image attachments as before.
   */
  images?: FeedPostImage[];
  /**
   * True when the reader wrote this post: the server's own
   * `currentUserId === post.authorId`, decided where both ids exist (the feed
   * never carries either id). Only then does the card offer Edit Project.
   * Older servers send none, and no post is treated as the reader's.
   */
  mine?: boolean;
  /**
   * 'institution' when only the posting institution's members and confirmed
   * students can read it (the server already left it out for everyone else);
   * 'public' otherwise. Absent on an older server.
   */
  audience?: 'public' | 'institution';
  /**
   * True when the reader has already applied to this opening: the server
   * knows it, so the Apply button comes back dimmed and asks for nothing more.
   */
  applied?: boolean;
  /**
   * True when the post's IP status puts its body and files behind an NDA
   * (objective #5). The card still shows title, author and details; the
   * excerpt and attachments are withheld until `ndaState` says this viewer
   * may read them. Absent on older servers, read as not gated.
   */
  gated?: boolean;
  /**
   * This viewer's NDA state for the post: 'none' | 'pending' | 'revoked' |
   * 'approved' | 'owner'. When present the server is the authority (the
   * browser's local record only mirrors it); absent means an older server
   * and the local record may still speak.
   */
  ndaState?: NdaState;
}

/** The viewer's NDA state for one gated post, as the feed sends it. */
export type NdaState = 'none' | 'pending' | 'revoked' | 'approved' | 'owner';

/** One file attached to a post, as the feed list sends it: metadata and scan only. */
export interface FeedAttachment {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  /** True once the virus scan passed; only clean files are ever shown or linked. */
  clean: boolean;
  /** Pending, clean, infected, failed or stalled - from the server. Older servers send none. */
  scanStatus?: "pending" | "clean" | "infected" | "failed" | "stalled";
  /** 'on_request': readers ask the owner first (older servers send none, read as open). */
  access?: 'open' | 'on_request';
}

/** Where an attachment's file is served from (the session cookie is sent with it). */
export function attachmentUrl(postId: string, attachmentId: string): string {
  return `${API_BASE_URL}${FEED_ROUTE}/${postId}/attachments/${attachmentId}/file`;
}

/**
 * A small, cached WebP for an image attachment drawn inside a post. The
 * original (above) is still the download and the full-size viewer's source.
 */
export function attachmentImageUrl(postId: string, attachmentId: string, width: 480 | 960): string {
  return `${API_BASE_URL}${FEED_ROUTE}/${postId}/attachments/${attachmentId}/image?width=${width}`;
}

/** Public preview image for a post (no NDA required). */
export function publicPreviewUrl(postId: string, width: 480 | 960): string {
  return `${API_BASE_URL}${FEED_ROUTE}/${postId}/public-preview?width=${width}`;
}

/** A 480/960 srcSet for the post card, so a phone never downloads a 2800 px original. */
export function attachmentSrcSet(postId: string, attachmentId: string): string {
  return `${attachmentImageUrl(postId, attachmentId, 480)} 480w, ${attachmentImageUrl(postId, attachmentId, 960)} 960w`;
}

export interface FeedPage {
  posts: FeedPost[];
  /** Published posts matching the filters in total, across all pages. */
  total: number;
}

/**
 * One `account=mine` page: the account's own posts and the keyset cursor to
 * the next one. Deliberately no `total` — the server never counts(*), so the
 * screen must not render a total it cannot have.
 */
export interface MyFeedPage {
  posts: FeedPost[];
  /** Opaque cursor for the next page; null when the account has no more. */
  nextCursor: string | null;
}

/**
 * Every state the feed may render, one by one like the wallet: loading, ready,
 * expired session, unreachable API, server error, unknown.
 */
export type FeedState =
  | { status: 'loading' }
  | { status: 'ready'; page: FeedPage }
  | FeedFailure;

/** Same states as FeedState, for the account's own feed page. */
export type MyFeedState =
  | { status: 'loading' }
  | { status: 'ready'; page: MyFeedPage }
  | FeedFailure;

/** The failure half of any feed request, mapped in exactly one place. */
type FeedFailure =
  | { status: 'expired' }
  | { status: 'unreachable'; message: string }
  | { status: 'error'; message: string }
  | { status: 'unknown' };

/** One ApiError, read the same way by both feed fetchers. */
function feedFailure(error: unknown): FeedFailure {
  if (error instanceof ApiError) {
    if (error.status === 401) return { status: 'expired' };
    if (error.status === 400 || error.status === 404) return { status: 'unknown' };
    if (error.status === undefined) return { status: 'unreachable', message: getErrorMessage(error) };
    return { status: 'error', message: getErrorMessage(error) };
  }
  return { status: 'unreachable', message: GENERIC_MESSAGE };
}

const ACCOUNT_TYPES = new Set<unknown>(['individual', 'organization', 'institution']);

/** A profile text field, or null when it is missing/empty/not text. */
function profileText(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** A profile number, or null when it is missing/not an integer. */
function profileYear(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

/** The embedded education rows; anything odd degrades to empty, never rejects the post. */
function profileEducation(value: unknown): FeedEducationEntry[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 30).flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return [];
    const e = entry as Record<string, unknown>;
    if (typeof e['institutionName'] !== 'string' || e['institutionName'] === '') return [];
    return [{
      institutionName: e['institutionName'],
      qualificationLevel: typeof e['qualificationLevel'] === 'string' ? e['qualificationLevel'] : '',
      degreeField: typeof e['degreeField'] === 'string' ? e['degreeField'] : null,
      startYear: profileYear(e['startYear']),
      endYear: profileYear(e['endYear']),
      grade: typeof e['grade'] === 'string' ? e['grade'] : null,
    }];
  });
}

/** The embedded employment rows; anything odd degrades to empty, never rejects the post. */
function profileExperience(value: unknown): FeedExperienceEntry[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 30).flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return [];
    const e = entry as Record<string, unknown>;
    if (typeof e['organisationName'] !== 'string' || e['organisationName'] === '') return [];
    return [{
      organisationName: e['organisationName'],
      title: typeof e['title'] === 'string' ? e['title'] : '',
      startYear: profileYear(e['startYear']),
      endYear: profileYear(e['endYear']),
    }];
  });
}

/** The embedded certifications; anything odd degrades to empty. */
function profileCertifications(value: unknown): FeedCertificationEntry[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 30).flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return [];
    const c = entry as Record<string, unknown>;
    if (typeof c['name'] !== 'string' || c['name'] === '') return [];
    return [{
      name: c['name'],
      issuer: typeof c['issuer'] === 'string' ? c['issuer'] : null,
      year: profileYear(c['year']),
    }];
  });
}

/** A profile string list (skills, roles); anything odd reads as none. */
function profileList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === 'string' && entry !== '').slice(0, 30);
}

/**
 * The embedded author profile. `null` (private) and an object (public) are
 * both answers; anything else — an older server, an organisation, junk — is
 * "no profile block", which the drawer reads as the compact author line.
 * One odd field inside degrades to null/empty, never rejects the post.
 */
function parseAuthorProfile(raw: unknown): FeedAuthorProfile | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const links: Record<string, string> = {};
  const rawLinks = r['socialLinks'];
  if (typeof rawLinks === 'object' && rawLinks !== null && !Array.isArray(rawLinks)) {
    for (const [key, value] of Object.entries(rawLinks as Record<string, unknown>)) {
      if (typeof value === 'string' && value.startsWith('https://')) links[key] = value;
    }
  }
  const id = profileText(r['id']);
  if (id === null) return undefined;
  return {
    id,
    username: profileText(r['username']),
    bio: profileText(r['bio']),
    location: profileText(r['location']),
    skills: profileList(r['skills']),
    portfolioUrl: profileText(r['portfolioUrl']),
    socialLinks: links,
    roles: profileList(r['roles']),
    institution: profileText(r['institution']),
    verified: r['verified'] === true,
    education: profileEducation(r['education']),
    experience: profileExperience(r['experience']),
    certifications: profileCertifications(r['certifications']),
  };
}

/**
 * The feed's attachment list, read defensively: an absent list (an older
 * server) stays `undefined` so the card falls back to its cover and count,
 * junk entries are dropped rather than guessed at, and the server's
 * `scanStatus` becomes the `clean` flag the card filters on — only a file
 * the virus scan passed is ever shown or linked.
 */
function parseAttachments(raw: unknown): FeedAttachment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.flatMap((item): FeedAttachment[] => {
    if (typeof item !== 'object' || item === null) return [];
    const a = item as Record<string, unknown>;
    if (typeof a['id'] !== 'string' || typeof a['fileName'] !== 'string') return [];
    return [{
      id: a['id'],
      fileName: a['fileName'],
      contentType: typeof a['contentType'] === 'string' ? a['contentType'] : '',
      sizeBytes: typeof a['sizeBytes'] === 'number' && a['sizeBytes'] >= 0 ? Math.floor(a['sizeBytes']) : 0,
      clean: a['scanStatus'] === 'clean',
      ...(typeof a['scanStatus'] === 'string' &&
      ['pending', 'clean', 'infected', 'failed', 'stalled'].includes(a['scanStatus'])
        ? { scanStatus: a['scanStatus'] as FeedAttachment['scanStatus'] }
        : {}),
      access: a['access'] === 'on_request' ? 'on_request' : 'open',
    }];
  });
}

/** Validates one post; anything missing or mistyped rejects the whole page. */
export function parsePost(raw: unknown): FeedPost | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r['id'] !== 'string' || r['id'] === '') return null;
  if (!ACCOUNT_TYPES.has(r['accountType'])) return null;
  if (typeof r['postType'] !== 'string' || r['postType'] === '') return null;
  const title = r['title'] === null ? null : typeof r['title'] === 'string' ? r['title'] : undefined;
  if (title === undefined) return null;
  const excerpt = r['excerpt'] === null ? null : typeof r['excerpt'] === 'string' ? r['excerpt'] : undefined;
  if (excerpt === undefined) return null;

  // Tags as saved. Anything unknown (a number, an object) becomes null, which
  // the cards render as no tags; a screen never invents tags.
  const tags:
    | string[] | string | null =
    Array.isArray(r['tags']) || r['tags'] === null || typeof r['tags'] === 'string'
      ? (r['tags'] as string[] | string | null)
      : null;

  if (typeof r['publishedAt'] !== 'string' || r['publishedAt'] === '') return null;
  const author = r['author'];
  if (typeof author !== 'object' || author === null) return null;
  const a = author as Record<string, unknown>;
  if (typeof a['displayName'] !== 'string' || a['displayName'] === '') return null;
  const avatarUrl =
    a['avatarUrl'] === null ? null : typeof a['avatarUrl'] === 'string' ? a['avatarUrl'] : undefined;
  if (avatarUrl === undefined) return null;
  const profile = parseAuthorProfile(a['profile']);
  // The body's logo reads like the avatar, with one honest relaxation: an
  // older server that sends no logo/verified at all yields "no logo, not
  // verified" instead of a dead page — a missing field must never render a
  // tick it cannot prove. Present-but-wrong-typed still rejects: that is the
  // contract drifting, not an old server.
  const logoUrl =
    a['logoUrl'] === undefined || a['logoUrl'] === null
      ? null
      : typeof a['logoUrl'] === 'string'
        ? a['logoUrl']
        : undefined;
  if (logoUrl === undefined) return null;
  if (a['verified'] !== undefined && typeof a['verified'] !== 'boolean') return null;
  const verified = a['verified'] === true;
  // The handle, so a name in the feed can open the person's profile. Absent
  // on an older server, or for an organisation, which has no profile page.
  const username = typeof a['username'] === 'string' && a['username'] !== '' ? a['username'] : null;
  // Only text values are kept; a missing, mistyped or odd `details` is no details.
  const details: Record<string, string> = {};
  if (typeof r['details'] === 'object' && r['details'] !== null && !Array.isArray(r['details'])) {
    for (const [key, value] of Object.entries(r['details'] as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim() !== '') details[key] = value;
    }
  }
  return {
    id: r['id'],
    postType: r['postType'],
    accountType: r['accountType'] as FeedAccountType,
    title,
    excerpt,
    tags,
    publishedAt: r['publishedAt'],
    author: { displayName: a['displayName'], avatarUrl, username, logoUrl, verified, profile },
    details,
    stats: parseStats(r['stats']),
    attachmentCount: typeof r['attachmentCount'] === 'number' && r['attachmentCount'] > 0 ? Math.floor(r['attachmentCount']) : 0,
    coverId: typeof r['coverId'] === 'string' && r['coverId'] !== '' ? r['coverId'] : null,
    attachments: parseAttachments(r['attachments']),
    images: parsePostImages(r['images']),
    // Absent (undefined) on an older server, so every post reads as not mine
    // and nobody but the author is ever offered Edit.
    mine: r['mine'] === undefined ? undefined : r['mine'] === true,
    applied: r['applied'] === undefined ? undefined : r['applied'] === true,
    // Absent on an older server: the post reads as not gated, and the local
    // NDA record (lib/posts/nda.ts) keeps its old say. Present-but-mistyped
    // falls back to the safe reading rather than rejecting the post.
    gated: r['gated'] === undefined ? undefined : r['gated'] === true,
    ndaState: NDA_STATES.has(r['ndaState'] as NdaState)
      ? (r['ndaState'] as NdaState)
      : undefined,
    audience: r['audience'] === 'institution' ? 'institution' : r['audience'] === 'public' ? 'public' : undefined,
  };
}

/** The ndaState values the server may send; anything else reads as absent. */
const NDA_STATES: ReadonlySet<string> = new Set(['none', 'pending', 'revoked', 'approved', 'owner']);

/**
 * Validates whatever the API returned. One bad post means the contract is
 * off, and the screen gets `unknown` instead of half-understood data.
 */
export function parseFeedPage(data: unknown): FeedPage | null {
  if (typeof data !== 'object' || data === null) return null;
  const raw = data as Record<string, unknown>;
  if (typeof raw['total'] !== 'number' || !Number.isInteger(raw['total']) || raw['total'] < 0)
    return null;
  if (!Array.isArray(raw['posts'])) return null;
  const posts: FeedPost[] = [];
  for (const item of raw['posts']) {
    const post = parsePost(item);
    if (!post) return null;
    posts.push(post);
  }
  return { posts, total: raw['total'] };
}

/**
 * Validates one `account=mine` page. Same post reader as the global page —
 * only the envelope differs: a cursor instead of a total. A response that
 * carries `total` (the wrong scope) or no `nextCursor` at all is not this
 * page, so the screen gets `unknown` rather than a lie.
 */
export function parseMyFeedPage(data: unknown): MyFeedPage | null {
  if (typeof data !== 'object' || data === null) return null;
  const raw = data as Record<string, unknown>;
  if (!Array.isArray(raw['posts'])) return null;
  if (raw['nextCursor'] !== null && typeof raw['nextCursor'] !== 'string') return null;
  const posts: FeedPost[] = [];
  for (const item of raw['posts']) {
    const post = parsePost(item);
    if (!post) return null;
    posts.push(post);
  }
  return { posts, nextCursor: raw['nextCursor'] as string | null };
}

/**
 * Fetches one page of published posts. Fetched through the session cookie.
 * `domain` and `type` are catalog ids the pills pass; anything else is this
 * module's caller's error and the API will 400 it.
 */
export async function fetchPublishedFeed(
  limit: number,
  offset: number,
  filters: { domain?: string; type?: string } = {},
): Promise<FeedState> {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (filters.domain) params.set('domain', filters.domain);
  if (filters.type) params.set('type', filters.type);
  try {
    const response = await apiClient.get(`${FEED_ROUTE}?${params.toString()}`);
    const page = parseFeedPage(response.data);
    return page ? { status: 'ready', page } : { status: 'unknown' };
  } catch (error) {
    return feedFailure(error);
  }
}

/**
 * Fetches one page of the viewer's OWN account's posts (`account=mine`):
 * a person's own, or their organisation's / institution's. Keyset paging —
 * pass the previous page's `nextCursor` (null/undefined for the first page).
 * The response carries no total, so neither does this state.
 */
export async function fetchMyFeed(
  limit: number,
  cursor?: string | null,
  filters: { domain?: string; type?: string } = {},
): Promise<MyFeedState> {
  const params = new URLSearchParams({ account: 'mine', limit: String(limit) });
  if (cursor) params.set('cursor', cursor);
  if (filters.domain) params.set('domain', filters.domain);
  if (filters.type) params.set('type', filters.type);
  try {
    const response = await apiClient.get(`${FEED_ROUTE}?${params.toString()}`);
    const page = parseMyFeedPage(response.data);
    return page ? { status: 'ready', page } : { status: 'unknown' };
  } catch (error) {
    return feedFailure(error);
  }
}

/**
 * Fetches one page of an organisation's or institution's published posts
 * (`GET /api/feed/page/:kind/:slug`), for its page's Recent posts and
 * Openings. Same envelope as `account=mine`: keyset cursor, no total.
 * `openings` keeps only posts people can apply to.
 */
export async function fetchPagePosts(
  kind: 'organization' | 'institution',
  slug: string,
  options: { limit?: number; cursor?: string | null; openings?: boolean } = {},
): Promise<MyFeedState> {
  const params = new URLSearchParams({ limit: String(options.limit ?? 10) });
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.openings) params.set('openings', 'true');
  try {
    const response = await apiClient.get(`${FEED_ROUTE}/page/${kind}/${encodeURIComponent(slug)}?${params.toString()}`);
    const page = parseMyFeedPage(response.data);
    return page ? { status: 'ready', page } : { status: 'unknown' };
  } catch (error) {
    return feedFailure(error);
  }
}

/** The tags of one feed post, in words, through the one reader for both forms. */
export function feedTags(post: Pick<FeedPost, 'tags'>): string[] {
  return tagsOf(post as unknown as Pick<PostDetails, 'tags'>);
}

/** How many published posts there are in total and in each domain (for the filter pills). */
export interface FeedCounts {
  total: number;
  domains: Record<string, number>;
}

export function parseFeedCounts(raw: unknown): FeedCounts | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
  const total = count(r['total']);
  if (total === null || typeof r['domains'] !== 'object' || r['domains'] === null) return null;
  const domains: Record<string, number> = {};
  for (const [key, value] of Object.entries(r['domains'] as Record<string, unknown>)) {
    const n = count(value);
    if (n === null) return null;
    domains[key] = n;
  }
  return { total, domains };
}

/** The real counts, or null when they cannot be read (the pills then show no number, never a made-up one). */
export async function fetchFeedCounts(): Promise<FeedCounts | null> {
  try {
    const { data } = await apiClient.get(`${FEED_ROUTE}/counts`);
    return parseFeedCounts(data);
  } catch {
    return null;
  }
}

/** One post picture as the feed sends it. */
export interface FeedPostImage {
  assetId: string;
  url: string;
  urls: Record<string, string>;
  caption: string | null;
  altText: string | null;
  width: number | null;
  height: number | null;
}

/** The feed's `images`, read defensively: anything malformed is dropped, an https link is required. */
export function parsePostImages(raw: unknown): FeedPostImage[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.flatMap((item): FeedPostImage[] => {
    if (!item || typeof item !== 'object') return [];
    const i = item as Record<string, unknown>;
    if (typeof i.assetId !== 'string' || typeof i.url !== 'string' || !/^https?:\/\//.test(i.url)) return [];
    const urls: Record<string, string> = {};
    if (i.urls && typeof i.urls === 'object') {
      for (const [k, v] of Object.entries(i.urls as Record<string, unknown>)) if (typeof v === 'string') urls[k] = v;
    }
    return [
      {
        assetId: i.assetId,
        url: i.url,
        urls,
        caption: typeof i.caption === 'string' ? i.caption : null,
        altText: typeof i.altText === 'string' ? i.altText : null,
        width: typeof i.width === 'number' ? i.width : null,
        height: typeof i.height === 'number' ? i.height : null,
      },
    ].slice(0, 5);
  });
}
