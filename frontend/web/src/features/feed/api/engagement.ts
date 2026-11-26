import { ApiError, apiClient, getErrorMessage } from '@/shared/api-client/client';
import { GENERIC_MESSAGE } from '@shared/api/user-message';

import { FEED_ROUTE, parsePost, type FeedPost } from '@/features/feed/api/feed';

/**
 * Likes, reshares and comments on a published post, and the single-post read
 * the detail page uses. Every call answers the fresh counts so the screen
 * never has to guess them.
 *
 *   POST/DELETE /api/feed/:id/like        { stats }
 *   POST/DELETE /api/feed/:id/reshare     { stats }
 *   GET/POST    /api/feed/:id/comments    { comments, nextCursor } / { comment }
 *                                         (top-level comments, oldest first; POST takes
 *                                         an optional parentId to reply)
 *   GET         /api/feed/:id/comments/:commentId/replies   { replies, nextCursor }
 *   DELETE      /api/feed/:id/comments/:commentId
 *   GET         /api/feed/:id             { post }
 */

export interface PostStats {
  likes: number;
  comments: number;
  reshares: number;
  liked: boolean;
  reshared: boolean;
}

export const NO_STATS: PostStats = { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false };

export interface PostComment {
  id: string;
  body: string;
  createdAt: string;
  /** `username` links the name to /profile/<username>; null when the account has none. */
  /** `verified` is the author's work-email tick. */
  author: { displayName: string; avatarUrl: string | null; username: string | null; verified?: boolean };
  mine: boolean;
  /** The comment this one answers; null for a top-level comment. */
  parentId: string | null;
  /** The top-level comment of the conversation; null for a top-level comment. */
  rootId: string | null;
  /** Live replies under a top-level comment. */
  replyCount: number;
  /** Whose comment this answers ("Replying to @username"). */
  replyTo: { username: string; displayName: string } | null;
  /** "@handles" in the body that are real accounts; only these become links. */
  mentions: string[];
  /** Deleted, kept only as the head of a conversation that has replies. */
  deleted: boolean;
}

/** A page of comments or replies, oldest first. */
export interface CommentPage {
  comments: PostComment[];
  nextCursor: string | null;
}

/** The longest comment the server accepts. */
export const COMMENT_MAX = 1000;

/** Reads the stats object leniently: a missing or odd one is "no activity". */
export function parseStats(raw: unknown): PostStats {
  if (typeof raw !== 'object' || raw === null) return { ...NO_STATS };
  const r = raw as Record<string, unknown>;
  const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return {
    likes: count(r['likes']),
    comments: count(r['comments']),
    reshares: count(r['reshares']),
    liked: r['liked'] === true,
    reshared: r['reshared'] === true,
  };
}

async function statsCall(call: Promise<{ data: unknown }>): Promise<PostStats> {
  const { data } = await call;
  return parseStats((data as { stats?: unknown } | null)?.stats);
}

export const setLike = (postId: string, on: boolean) =>
  statsCall(on ? apiClient.post(`${FEED_ROUTE}/${postId}/like`) : apiClient.delete(`${FEED_ROUTE}/${postId}/like`));

export const setReshare = (postId: string, on: boolean) =>
  statsCall(
    on ? apiClient.post(`${FEED_ROUTE}/${postId}/reshare`) : apiClient.delete(`${FEED_ROUTE}/${postId}/reshare`),
  );

function parseComment(raw: unknown): PostComment | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const a = r['author'] as Record<string, unknown> | null;
  if (typeof r['id'] !== 'string' || typeof r['body'] !== 'string' || typeof r['createdAt'] !== 'string') return null;
  if (typeof a !== 'object' || a === null || typeof a['displayName'] !== 'string') return null;
  const id = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const to = r['replyTo'] as Record<string, unknown> | null;
  return {
    id: r['id'],
    body: r['body'],
    createdAt: r['createdAt'],
    author: {
      displayName: a['displayName'],
      avatarUrl: typeof a['avatarUrl'] === 'string' ? a['avatarUrl'] : null,
      username: id(a['username']),
      verified: a['verified'] === true,
    },
    mine: r['mine'] === true,
    parentId: id(r['parentId']),
    rootId: id(r['rootId']),
    replyCount:
      typeof r['replyCount'] === 'number' && Number.isFinite(r['replyCount']) && r['replyCount'] > 0
        ? Math.floor(r['replyCount'])
        : 0,
    replyTo:
      to && typeof to === 'object' && typeof to['username'] === 'string' && to['username']
        ? { username: to['username'], displayName: typeof to['displayName'] === 'string' ? to['displayName'] : to['username'] }
        : null,
    mentions: Array.isArray(r['mentions']) ? r['mentions'].filter((m): m is string => typeof m === 'string') : [],
    deleted: r['deleted'] === true,
  };
}

function parsePage(data: unknown, key: 'comments' | 'replies'): CommentPage {
  const body = (data ?? {}) as Record<string, unknown>;
  const list = body[key];
  return {
    comments: Array.isArray(list) ? list.map(parseComment).filter((c): c is PostComment => c !== null) : [],
    nextCursor: typeof body['nextCursor'] === 'string' && body['nextCursor'] ? body['nextCursor'] : null,
  };
}

/** One page of a post's top-level comments, oldest first. */
export async function fetchCommentPage(postId: string, cursor?: string | null): Promise<CommentPage> {
  const { data } = await apiClient.get(`${FEED_ROUTE}/${postId}/comments`, {
    params: cursor ? { cursor } : undefined,
  });
  return parsePage(data, 'comments');
}

/** The first page of a post's top-level comments (kept for callers that need only the list). */
export async function fetchComments(postId: string): Promise<PostComment[]> {
  return (await fetchCommentPage(postId)).comments;
}

/** One page of the replies under a top-level comment, oldest first. */
export async function fetchReplies(postId: string, commentId: string, cursor?: string | null): Promise<CommentPage> {
  const { data } = await apiClient.get(`${FEED_ROUTE}/${postId}/comments/${commentId}/replies`, {
    params: cursor ? { cursor } : undefined,
  });
  return parsePage(data, 'replies');
}

/** A top-level comment, or a reply when `parentId` is given. */
export async function addComment(postId: string, body: string, parentId?: string | null): Promise<PostComment> {
  const { data } = await apiClient.post(`${FEED_ROUTE}/${postId}/comments`, parentId ? { body, parentId } : { body });
  const comment = parseComment((data as { comment?: unknown } | null)?.comment);
  if (!comment) throw new ApiError('The server answered in a shape this screen does not understand.');
  return comment;
}

/**
 * Applies to a job or internship opening. The server is idempotent: asking
 * again answers that the request is already in, and sends no second
 * notification.
 */
export async function applyToPost(postId: string): Promise<{ applied: boolean; alreadyApplied: boolean }> {
  const { data } = await apiClient.post(`${FEED_ROUTE}/${postId}/apply`);
  const body = (data ?? {}) as Record<string, unknown>;
  return { applied: body['applied'] !== false, alreadyApplied: body['alreadyApplied'] === true };
}

/** The fields of the Apply tab on a job or internship opening. */
export interface ApplicationDetails {
  name: string;
  qualification?: string;
  experience?: string;
  message: string;
}

/**
 * Submits the Apply tab: the server stores the details on the application and
 * notifies the post author with everything the applicant wrote.
 */
export async function applyWithDetails(
  postId: string,
  details: ApplicationDetails,
): Promise<{ applied: boolean; alreadyApplied: boolean }> {
  const { data } = await apiClient.post(`${FEED_ROUTE}/${postId}/apply-with-details`, details);
  const body = (data ?? {}) as Record<string, unknown>;
  return { applied: body['applied'] !== false, alreadyApplied: body['alreadyApplied'] === true };
}

/** A reply to a comment (or to a reply, which is stored under the same root). */
export async function addReply(postId: string, commentId: string, body: string): Promise<PostComment> {
  const { data } = await apiClient.post(`${FEED_ROUTE}/${postId}/comments/${commentId}/replies`, { body });
  const comment = parseComment((data as { comment?: unknown } | null)?.comment);
  if (!comment) throw new ApiError('The server answered in a shape this screen does not understand.');
  return comment;
}

export async function deleteComment(postId: string, commentId: string): Promise<void> {
  await apiClient.delete(`${FEED_ROUTE}/${postId}/comments/${commentId}`);
}

/** A published post in full: the card fields plus the whole text. */
export interface PostAttachment {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  /** Only a clean file can be opened or downloaded. */
  clean: boolean;
  /** Who may download it: every reader, or only the people the owner approves. */
  access?: 'open' | 'on_request';
}

export interface PostDetail extends FeedPost {
  body: string | null;
  attachments: PostAttachment[];
}

function parseAttachments(raw: unknown): PostAttachment[] {
  if (!Array.isArray(raw)) return [];
  const out: PostAttachment[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const r = item as Record<string, unknown>;
    if (typeof r['id'] !== 'string' || typeof r['fileName'] !== 'string' || typeof r['contentType'] !== 'string') continue;
    out.push({
      id: r['id'],
      fileName: r['fileName'],
      contentType: r['contentType'],
      sizeBytes: typeof r['sizeBytes'] === 'number' ? r['sizeBytes'] : 0,
      clean: r['scanStatus'] === 'clean',
      access: r['access'] === 'on_request' ? 'on_request' : 'open',
    });
  }
  return out;
}

export type DetailState =
  | { status: 'ready'; post: PostDetail }
  | { status: 'missing' }
  | { status: 'expired' }
  | { status: 'error'; message: string };

export async function fetchPostDetail(postId: string): Promise<DetailState> {
  try {
    const { data } = await apiClient.get(`${FEED_ROUTE}/${postId}`);
    const raw = (data as { post?: Record<string, unknown> } | null)?.post;
    // The detail has the full body where the list has an excerpt.
    const post = raw ? parsePost({ ...raw, excerpt: raw['body'] ?? null }) : null;
    if (!post) return { status: 'error', message: 'This post could not be read.' };
    return {
      status: 'ready',
      post: { ...post, body: typeof raw!['body'] === 'string' ? (raw!['body'] as string) : null, attachments: parseAttachments(raw!['attachments']) },
    };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) return { status: 'expired' };
      if (error.status === 404 || error.status === 400) return { status: 'missing' };
      return { status: 'error', message: getErrorMessage(error) };
    }
    return { status: 'error', message: GENERIC_MESSAGE };
  }
}

/** The numbers on the home screen's profile card: this person's own posts, and the likes and reshares they got. */
export interface ProfileMetrics {
  posts: number;
  likes: number;
  reshares: number;
  /** How many connections this person has. */
  connections: number;
}

export function parseProfileMetrics(raw: unknown): ProfileMetrics | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
  const posts = count(r['posts']);
  const likes = count(r['likes']);
  const reshares = count(r['reshares']);
  const connections = count(r['connections']);
  return posts === null || likes === null || reshares === null || connections === null
    ? null
    : { posts, likes, reshares, connections };
}

/** The numbers, or null when they cannot be read (the card then shows dashes, never made-up figures). */
export async function fetchProfileMetrics(): Promise<ProfileMetrics | null> {
  try {
    const { data } = await apiClient.get('/api/me/post-stats');
    return parseProfileMetrics(data);
  } catch {
    return null;
  }
}
