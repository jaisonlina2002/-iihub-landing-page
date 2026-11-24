/**
 * Client for the posts service's drafts and publish routes (`/api/posts`, see
 * docs/features/post-drafts-publish.md). The account is taken from the session on the
 * server, so nothing here ever sends an account id or a balance.
 */

import { API_BASE_URL } from '@/shared/api-client/client';
import { safeServerText, statusMessage } from '@shared/api/user-message';

export interface PostRecord {
  id: string;
  accountType: string;
  /** One of the codes in `types.ts`. */
  postType: string;
  status: 'draft' | 'published' | string;
  title: string | null;
  body: string | null;
  /** What the screen keeps beyond title and description: tags and the type's extra fields. */
  details: PostDetails;
  /** Sent back as `expectedVersion` when editing, so a stale save is refused. */
  version: number;
  /** 'public', or 'institution' (an institution's members and associated people only). Older servers send none. */
  audience?: 'public' | 'institution' | string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PostDetails {
  /** A list from the older client, a comma-joined string from the create page; read it with tagsOf(). */
  tags?: string[] | string;
  fields?: Record<string, string>;
}

export interface DraftInput {
  postType: string;
  title: string;
  body: string;
  details: PostDetails;
}

/** An error from the posts service, with the parts the screens act on. */
export class PostsError extends Error {
  readonly status?: number;
  /** "insufficient_credits" on a 402. */
  readonly code?: string;
  /** The balance the server saw, on a 402. */
  readonly balance?: number;
  /** The fields that stopped a publish, on a 422. */
  readonly missing?: string[];

  constructor(message: string, status?: number, extra: { code?: string; balance?: number; missing?: string[] } = {}) {
    super(message);
    this.name = 'PostsError';
    this.status = status;
    this.code = extra.code;
    this.balance = extra.balance;
    this.missing = extra.missing;
  }
}

async function call<T>(method: string, path: string, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      credentials: 'include',
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new PostsError('We could not reach the server. Check your connection and try again.');
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // 204 and empty bodies
  }

  if (!response.ok) {
    const message = safeServerText(response.status, data?.message);
    throw new PostsError(
      response.status === 401
        ? 'Your session has ended. Please sign in again.'
        : (message ?? statusMessage(response.status)),
      response.status,
      {
        code: typeof data?.code === 'string' ? data.code : undefined,
        balance: typeof data?.balance === 'number' ? data.balance : undefined,
        missing: Array.isArray(data?.missing) ? (data.missing as string[]) : undefined,
      },
    );
  }
  return data as T;
}

export const createDraft = async (input: DraftInput) =>
  (await call<{ post: PostRecord }>('POST', '/api/posts/drafts', input)).post;

export const updateDraft = async (id: string, expectedVersion: number, input: DraftInput) =>
  (await call<{ post: PostRecord }>('PATCH', `/api/posts/${id}`, { expectedVersion, ...input })).post;

export const getPost = async (id: string) => (await call<{ post: PostRecord }>('GET', `/api/posts/${id}`)).post;

/**
 * The account's own drafts, newest edit first. The service caps `limit` at 50
 * and answers `total`, so screens page with `offset` (0, limit, 2·limit, …).
 */
export const listDrafts = (limit = 20, offset = 0) =>
  call<{ drafts: PostRecord[]; total: number }>(
    'GET',
    `/api/posts/drafts?limit=${limit}&offset=${offset}`,
  );

/** A published post with its engagement, from `GET /api/posts/published`. */
export interface PublishedPostRecord extends PostRecord {
  likes: number;
  comments: number;
  reshares: number;
}

/**
 * The account's own published posts, newest first, paged like listDrafts
 * (`limit` capped at 50, `total` for the pager).
 */
export const listPublished = (limit = 20, offset = 0, types?: readonly string[]) =>
  call<{ posts: PublishedPostRecord[]; total: number }>(
    'GET',
    `/api/posts/published?limit=${limit}&offset=${offset}${types && types.length > 0 ? `&types=${types.join(',')}` : ''}`,
  );

/** The post types an institution's "Projects" are. */
export const PROJECT_POST_TYPES = ['ug_stem_project', 'pg_project', 'thesis', 'research_paper'] as const;

export const discardDraft = async (id: string) => {
  await call<null>('DELETE', `/api/posts/${id}`);
};

/**
 * Deletes one of your posts, draft or published, through the same route as
 * discardDraft. The service is expected to SOFT-delete a published post (it
 * leaves the feed and the author's lists, the row and its engagement stay for
 * audit) and to answer 403 to anyone but the author or an admin. A refusal
 * comes back as a PostsError with the server's own words.
 */
export const deletePost = async (id: string) => {
  await call<null>('DELETE', `/api/posts/${id}`);
};

/** Publishes and spends one credit. A repeat answers the same post with `charged: false`. */
export const publishPost = (id: string) =>
  call<{ post: PostRecord; charged: boolean }>('POST', `/api/posts/${id}/publish`);

/**
 * The tags of a post as a list, whichever form was saved: a list, or the
 * comma-joined string the create page writes. Anything else is no tags, so a
 * strange saved value can never break a screen.
 */
export function tagsOf(details: PostDetails | null | undefined): string[] {
  const raw: unknown = details?.tags;
  const parts = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  return parts
    .filter((t): t is string => typeof t === 'string')
    .map((t) => t.trim())
    .filter(Boolean);
}
