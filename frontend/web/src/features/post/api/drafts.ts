import { apiClient } from '../../../shared/api-client/client';
import { normalizeApiError } from '../../../shared/api-client/api-error';

/**
 * PST-05 drafts and publish (docs/features/post-drafts-publish.md). The create-post
 * screen saves through HERE instead of browser storage: create, edit
 * (optimistic version check) and publish all ride the session cookie that
 * `apiClient` already sends. The account and the balance always come from the
 * server, so no payload ever carries an account id or a credit figure.
 *
 * Failures arrive as the server wrote them (message, status, and for the two
 * structured answers the extra `missing`/`balance` fields), so screens can
 * explain exactly what happened without parsing axios.
 */

/** What the UI may see of a post: no storage keys, no author id. */
export interface ServerPost {
  id: string;
  accountType: string;
  postType: string;
  status: string;
  title: string | null;
  body: string | null;
  details: unknown;
  version: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** 'public', or 'institution' (institutions only). Older servers send none. */
  audience?: string;
}

/** A draft as the composer sends it; the account comes from the session. */
export interface DraftInput {
  postType: string;
  title: string;
  body: string;
  details: Record<string, unknown>;
  /** Institutions only: who may read it. Left out for everyone else. */
  audience?: 'public' | 'institution';
}

/** An edit carries the version the editor loaded (409 when it went stale). */
export interface DraftUpdateInput extends DraftInput {
  expectedVersion: number;
}

export interface PublishResult {
  post: ServerPost;
  /** True only on the call that actually spent the credit. */
  charged: boolean;
  /** True when this publish queued "Notify my students" (institutions only). */
  notifyingStudents?: boolean;
}

/** Optional publish choices; notifyStudents is for institutions only. */
export interface PublishOptions {
  notifyStudents?: { types?: string[] };
}

/** One classified failure of any draft/publish call. */
export interface DraftCallFailure {
  status?: number;
  code?: string;
  message: string;
  /** 422: the fields the server found missing (`title` | `body`). */
  missing?: string[];
  /** 402: the balance the server saw. */
  balance?: number;
}

async function unwrap<T>(work: () => Promise<{ data: T }>): Promise<T> {
  try {
    return (await work()).data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

/** POST /api/posts/drafts — only `postType` is required server-side. */
export async function createDraft(input: DraftInput): Promise<ServerPost> {
  const data = await unwrap(() =>
    apiClient.post<{ post: ServerPost }>('/api/posts/drafts', input),
  );
  return data.post;
}

/** PATCH /api/posts/:postId — a stale `expectedVersion` answers 409. */
export async function updateDraft(
  postId: string,
  input: DraftUpdateInput,
): Promise<ServerPost> {
  const data = await unwrap(() =>
    apiClient.patch<{ post: ServerPost }>(`/api/posts/${postId}`, input),
  );
  return data.post;
}

/** POST /api/posts/:postId/publish — spends exactly one credit; repeats are safe. */
export async function publishDraft(postId: string, options?: PublishOptions): Promise<PublishResult> {
  return unwrap(() =>
    options
      ? apiClient.post<PublishResult>(`/api/posts/${postId}/publish`, options)
      : apiClient.post<PublishResult>(`/api/posts/${postId}/publish`),
  );
}

/**
 * Reads a thrown failure into the shape the screens branch on. The shared
 * error normaliser already lifted the server's message; the 422 `missing`
 * list and the 402 `balance` still live in the response body, so they are
 * picked out of the original axios cause when there is one.
 */
export function draftFailure(error: unknown): DraftCallFailure {
  const normalized = normalizeApiError(error);
  const base: DraftCallFailure = {
    status: normalized.status,
    code: normalized.code,
    message: normalized.message,
  };
  const data = (
    normalized.cause as { response?: { data?: unknown } } | undefined
  )?.response?.data;
  if (typeof data === 'object' && data !== null) {
    const raw = data as Record<string, unknown>;
    if (Array.isArray(raw.missing)) {
      return {
        ...base,
        missing: raw.missing.filter((m): m is string => typeof m === 'string'),
      };
    }
    if (typeof raw.balance === 'number') {
      return { ...base, balance: raw.balance };
    }
  }
  return base;
}
