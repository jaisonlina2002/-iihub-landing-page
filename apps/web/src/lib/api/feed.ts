import { ApiError, apiClient } from '@/lib/api/client';
import { tagsOf, type PostDetails } from '@/lib/posts/api';

/**
 * Feed of published posts (M2-5-PST-09). Every signed-in member sees every
 * published post from every account; drafts of nobody. Read-only: nothing in
 * this module changes a post.
 *
 * CONTRACT (docs/M2-5-PST-02-api-contract.md, "Feed"):
 *   GET /api/feed?limit=&offset=&domain=&type=
 *   200 { "posts": [{ "id", "postType", "accountType", "title", "excerpt",
 *                     "tags", "publishedAt", "author": { "displayName",
 *                     "avatarUrl" } }], "total" }
 *   401 when the session has ended. limit>50 is capped server-side; a bad
 *   domain or type is a 400 and this module only ever sends catalog ids.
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
    avatarUrl: string | null;
  };
}

export interface FeedPage {
  posts: FeedPost[];
  /** Published posts matching the filters in total, across all pages. */
  total: number;
}

/**
 * Every state the feed may render, one by one like the wallet: loading, ready,
 * expired session, unreachable API, server error, unknown.
 */
export type FeedState =
  | { status: 'loading' }
  | { status: 'ready'; page: FeedPage }
  | { status: 'expired' }
  | { status: 'unreachable'; message: string }
  | { status: 'error'; message: string }
  | { status: 'unknown' };

const ACCOUNT_TYPES = new Set<unknown>(['individual', 'organization', 'institution']);

/** Validates one post; anything missing or mistyped rejects the whole page. */
function parsePost(raw: unknown): FeedPost | null {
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
  return {
    id: r['id'],
    postType: r['postType'],
    accountType: r['accountType'] as FeedAccountType,
    title,
    excerpt,
    tags,
    publishedAt: r['publishedAt'],
    author: { displayName: a['displayName'], avatarUrl },
  };
}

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
    if (error instanceof ApiError) {
      if (error.status === 401) return { status: 'expired' };
      if (error.status === 400 || error.status === 404) return { status: 'unknown' };
      if (error.status === undefined) return { status: 'unreachable', message: error.message };
      return { status: 'error', message: error.message };
    }
    return { status: 'unreachable', message: 'Unexpected error' };
  }
}

/** The tags of one feed post, in words, through the one reader for both forms. */
export function feedTags(post: Pick<FeedPost, 'tags'>): string[] {
  return tagsOf(post as unknown as Pick<PostDetails, 'tags'>);
}
