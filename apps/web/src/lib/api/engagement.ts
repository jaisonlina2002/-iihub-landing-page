import { ApiError, apiClient } from '@/lib/api/client';
import { GENERIC_MESSAGE } from './user-message';

import { FEED_ROUTE, parsePost, type FeedPost } from '@/lib/api/feed';

/**
 * Likes, reshares and comments on a published post, and the single-post read
 * the detail page uses. Every call answers the fresh counts so the screen
 * never has to guess them.
 *
 *   POST/DELETE /api/feed/:id/like        { stats }
 *   POST/DELETE /api/feed/:id/reshare     { stats }
 *   GET/POST    /api/feed/:id/comments    { comments, nextCursor } / { comment }
 *   GET/POST    /api/feed/:id/comments/:commentId/replies  { replies, nextCursor } / { comment }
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
  author: { displayName: string; avatarUrl: string | null; username: string | null };
  mine: boolean;
  /** The top-level comment this replies to; null for a top-level comment (older servers send none). */
  parentId: string | null;
  /** Live replies under a top-level comment; 0 on a reply and on older servers. */
  replyCount: number;
}

/** One page of replies under a comment, oldest first. */
export interface ReplyPage {
  replies: PostComment[];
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
    },
    mine: r['mine'] === true,
    parentId: typeof r['parentId'] === 'string' ? r['parentId'] : null,
    replyCount:
      typeof r['replyCount'] === 'number' && Number.isFinite(r['replyCount']) && r['replyCount'] > 0
        ? Math.floor(r['replyCount'])
        : 0,
  };
}

/** Replies under one top-level comment, 20 at a time. */
export async function fetchReplies(postId: string, commentId: string, cursor?: string | null): Promise<ReplyPage> {
  const { data } = await apiClient.get(`${FEED_ROUTE}/${postId}/comments/${commentId}/replies`, {
    params: cursor ? { cursor } : undefined,
  });
  const r = (data ?? {}) as { replies?: unknown; nextCursor?: unknown };
  return {
    replies: Array.isArray(r.replies) ? r.replies.map(parseComment).filter((c): c is PostComment => c !== null) : [],
    nextCursor: typeof r.nextCursor === 'string' ? r.nextCursor : null,
  };
}

/** Reply to a comment or to a reply; the server files it under the top-level comment. */
export async function addReply(postId: string, commentId: string, body: string): Promise<PostComment> {
  const { data } = await apiClient.post(`${FEED_ROUTE}/${postId}/comments/${commentId}/replies`, { body });
  const comment = parseComment((data as { comment?: unknown } | null)?.comment);
  if (!comment) throw new ApiError('The server answered in a shape this screen does not understand.');
  return comment;
}

export async function fetchComments(postId: string): Promise<PostComment[]> {
  const { data } = await apiClient.get(`${FEED_ROUTE}/${postId}/comments`);
  const list = (data as { comments?: unknown } | null)?.comments;
  return Array.isArray(list) ? list.map(parseComment).filter((c): c is PostComment => c !== null) : [];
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
  /** 'on_request': readers ask the owner first and download a watermarked copy. */
  access: 'open' | 'on_request';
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
      return { status: 'error', message: error.message };
    }
    return { status: 'error', message: GENERIC_MESSAGE };
  }
}

/** The numbers on the home screen's profile card: this person's own posts, and the likes and reshares they got. */
export interface ProfileMetrics {
  posts: number;
  likes: number;
  reshares: number;
}

export function parseProfileMetrics(raw: unknown): ProfileMetrics | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
  const posts = count(r['posts']);
  const likes = count(r['likes']);
  const reshares = count(r['reshares']);
  return posts === null || likes === null || reshares === null ? null : { posts, likes, reshares };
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
