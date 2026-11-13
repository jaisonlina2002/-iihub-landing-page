import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import { decodeCursor, encodeCursor } from '../common/keyset-cursor';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/notification-types';

/** The first words of a comment, on one line, for the notification preview. */
export function previewOf(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** Most people one review can mention. */
const MENTIONS_MAX = 5;
/** Longest comment, same as the database column. */
const COMMENT_MAX = 1000;
/** Comments and replies per page; a client may ask for fewer, never more. */
export const COMMENT_PAGE = 20;
export const COMMENT_PAGE_MAX = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "@username" handles in a text, the way usernames are written (lowercase
 * letter first, then letters, digits, "." or "_", 3-30 long). A handle glued
 * to a word ("me@home.in") is not a mention: the "@" must start the text or
 * follow a character that cannot be part of a username. A trailing full stop
 * ends the sentence, not the handle.
 */
export function mentionHandles(text: string): string[] {
  const found = [...text.toLowerCase().matchAll(/(?:^|[^a-z0-9._@])@([a-z][a-z0-9._]{2,29})/g)].map((m) =>
    m[1]!.replace(/\.+$/, ''),
  );
  return [...new Set(found)].filter((handle) => handle.length >= 3);
}

/** Keyset cursor over (created_at, id), oldest first. */
function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString('base64url');
}
function decodeCursor(cursor: string | undefined): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  const [iso, id] = Buffer.from(cursor, 'base64url').toString().split('|');
  const createdAt = new Date(iso ?? '');
  if (!id || !UUID.test(id) || Number.isNaN(createdAt.getTime())) throw new BadRequestException('Invalid cursor');
  return { createdAt, id };
}
const pageSize = (limit?: number) =>
  Math.min(Math.max(limit && Number.isFinite(limit) ? Math.trunc(limit) : COMMENT_PAGE, 1), COMMENT_PAGE_MAX);

/** Top-level comments per page (the old unpaged list returned up to 200). */
export const COMMENTS_PAGE_MAX = 200;
/** Replies per page under one comment. */
export const REPLIES_PAGE_DEFAULT = 20;
export const REPLIES_PAGE_MAX = 100;
/**
 * Reply fan-out: besides the person replied to, the thread starter and the
 * post author, the authors of the newest THREAD_SCAN replies are told, at most
 * THREAD_NOTIFY_MAX of them. Bounded whatever the thread's size.
 */
export const THREAD_SCAN = 50;
export const THREAD_NOTIFY_MAX = 20;

/** The keyset for an oldest-first list: rows after (createdAt, id). */
function afterCursor(cursor: string | undefined) {
  if (!cursor) return {};
  const { at, id } = decodeCursor(cursor);
  return { OR: [{ createdAt: { gt: at } }, { createdAt: at, id: { gt: id } }] };
}

const COMMENT_SELECT = {
  id: true,
  body: true,
  createdAt: true,
  authorId: true,
  parentId: true,
  author: { select: { fullName: true, avatarUrl: true } },
} as const;

/** What the feed shows under a post: three counts and what this reader did. */
export interface PostStats {
  likes: number;
  comments: number;
  reshares: number;
  liked: boolean;
  reshared: boolean;
}

export interface CommentView {
  id: string;
  body: string;
  createdAt: Date;
  /** Username is null only for an account that has none. */
  author: { displayName: string; avatarUrl: string | null; username: string | null };
  /** True when the reader wrote it, so the web can offer Delete. */
  mine: boolean;
  /** The top-level comment this replies to; null for a top-level comment. */
  parentId: string | null;
  /** Live replies under a top-level comment (always 0 on a reply). */
  replyCount: number;
}

function toCommentView(
  r: {
    id: string;
    body: string;
    createdAt: Date;
    authorId: string;
    parentId: string | null;
    author: { fullName: string; avatarUrl: string | null };
  },
  viewerId: string,
  replyCount = 0,
): CommentView {
  return {
    id: r.id,
    body: r.body,
    createdAt: r.createdAt,
    author: { displayName: r.author.fullName, avatarUrl: r.author.avatarUrl ?? null },
    mine: r.authorId === viewerId,
    parentId: r.parentId ?? null,
    replyCount,
  };
}

const COMMENT_SELECT = {
  id: true,
  body: true,
  createdAt: true,
  deletedAt: true,
  authorId: true,
  parentId: true,
  rootId: true,
  replyToUserId: true,
  replyCount: true,
  author: { select: { fullName: true, avatarUrl: true, username: true } },
} as const;

type CommentRow = {
  id: string;
  body: string;
  createdAt: Date;
  deletedAt: Date | null;
  authorId: string;
  parentId: string | null;
  rootId: string | null;
  replyToUserId: string | null;
  replyCount: number;
  author: { fullName: string; avatarUrl: string | null; username: string | null };
};

const EMPTY: PostStats = { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false };

/**
 * Likes, reshares and comments on published posts. Everything a reader does
 * here is allowed on any post the feed can show them; a draft or deleted post
 * answers 404 the same way the feed does, so ids cannot be probed.
 */
@Injectable()
export class EngagementService {
  private readonly logger = new Logger(EngagementService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  /** Counts and the reader's own state for many posts, in four queries. */
  async statsFor(postIds: string[], viewerId: string): Promise<Map<string, PostStats>> {
    const out = new Map<string, PostStats>();
    if (postIds.length === 0) return out;
    const inPosts = { postId: { in: postIds } };

    const [likes, reshares, comments, mine] = await Promise.all([
      this.prisma.postLike.groupBy({ by: ['postId'], where: inPosts, _count: { _all: true } }),
      this.prisma.postReshare.groupBy({ by: ['postId'], where: inPosts, _count: { _all: true } }),
      this.prisma.postComment.groupBy({
        by: ['postId'],
        where: { ...inPosts, deletedAt: null },
        _count: { _all: true },
      }),
      Promise.all([
        this.prisma.postLike.findMany({ where: { ...inPosts, userId: viewerId }, select: { postId: true } }),
        this.prisma.postReshare.findMany({ where: { ...inPosts, userId: viewerId }, select: { postId: true } }),
      ]),
    ]);

    for (const id of postIds) out.set(id, { ...EMPTY });
    for (const r of likes) out.get(r.postId)!.likes = r._count._all;
    for (const r of reshares) out.get(r.postId)!.reshares = r._count._all;
    for (const r of comments) out.get(r.postId)!.comments = r._count._all;
    for (const r of mine[0]) out.get(r.postId)!.liked = true;
    for (const r of mine[1]) out.get(r.postId)!.reshared = true;
    return out;
  }

  /**
   * The numbers on the profile card: how many posts this person has published,
   * and how many likes and reshares those posts have received in all.
   */
  async profileStats(userId: string): Promise<{ posts: number; likes: number; reshares: number }> {
    const mine = { authorId: userId, status: 'published', deletedAt: null };
    const [posts, likes, reshares] = await Promise.all([
      this.prisma.post.count({ where: mine }),
      this.prisma.postLike.count({ where: { post: mine } }),
      this.prisma.postReshare.count({ where: { post: mine } }),
    ]);
    return { posts, likes, reshares };
  }

  async statsOne(postId: string, viewerId: string): Promise<PostStats> {
    return (await this.statsFor([postId], viewerId)).get(postId) ?? { ...EMPTY };
  }

  async setLike(viewerId: string, postId: string, on: boolean): Promise<PostStats> {
    const post = await this.requirePublished(postId);
    if (on) {
      await this.prisma.postLike.upsert({
        where: { postId_userId: { postId, userId: viewerId } },
        create: { postId, userId: viewerId },
        update: {},
      });
      await this.notifyPostAuthor(post, viewerId, NotificationType.POST_LIKED, 'Someone liked your post');
    } else {
      await this.prisma.postLike.deleteMany({ where: { postId, userId: viewerId } });
    }
    return this.statsOne(postId, viewerId);
  }

  async setReshare(viewerId: string, postId: string, on: boolean): Promise<PostStats> {
    await this.requirePublished(postId);
    if (on) {
      await this.prisma.postReshare.upsert({
        where: { postId_userId: { postId, userId: viewerId } },
        create: { postId, userId: viewerId },
        update: {},
      });
    } else {
      await this.prisma.postReshare.deleteMany({ where: { postId, userId: viewerId } });
    }
    return this.statsOne(postId, viewerId);
  }

  /**
   * Top-level comments, oldest first, keyset-paged on (createdAt, id), each
   * with its live reply count. Replies are read per thread with replies().
   * Served by post_comments_top_level_idx and post_comments_replies_idx.
   */
  async comments(
    viewerId: string,
    postId: string,
    page: { limit?: number; cursor?: string } = {},
  ): Promise<{ comments: CommentView[]; nextCursor: string | null }> {
    await this.requirePublished(postId);
    const limit = Math.min(Math.max(page.limit ?? COMMENTS_PAGE_MAX, 1), COMMENTS_PAGE_MAX);
    const rows = await this.prisma.postComment.findMany({
      where: { postId, parentId: null, deletedAt: null, ...afterCursor(page.cursor) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      select: COMMENT_SELECT,
    });
    const shown = rows.slice(0, limit);
    const counts = shown.length
      ? await this.prisma.postComment.groupBy({
          by: ['parentId'],
          where: { parentId: { in: shown.map((r) => r.id) }, deletedAt: null },
          _count: { _all: true },
        })
      : [];
    const replyCount = new Map(counts.map((c) => [c.parentId as string, c._count._all]));
    const last = shown[shown.length - 1];
    return {
      comments: shown.map((r) => toCommentView(r, viewerId, replyCount.get(r.id) ?? 0)),
      nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  /** Replies under one top-level comment, oldest first, keyset-paged. */
  async replies(
    viewerId: string,
    postId: string,
    commentId: string,
    page: { limit?: number; cursor?: string } = {},
  ): Promise<{ replies: CommentView[]; nextCursor: string | null }> {
    await this.requirePublished(postId);
    const root = await this.prisma.postComment.findFirst({
      where: { id: commentId, postId, parentId: null, deletedAt: null },
      select: { id: true },
    });
    if (!root) throw new NotFoundException('Comment not found.');
    const limit = Math.min(Math.max(page.limit ?? REPLIES_PAGE_DEFAULT, 1), REPLIES_PAGE_MAX);
    const rows = await this.prisma.postComment.findMany({
      where: { parentId: root.id, deletedAt: null, ...afterCursor(page.cursor) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      select: COMMENT_SELECT,
    });
    const shown = rows.slice(0, limit);
    const last = shown[shown.length - 1];
    return {
      replies: shown.map((r) => toCommentView(r, viewerId)),
      nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  /**
   * A reply to a comment. Threads are one level deep: replying to a reply
   * stores the new row under the same top-level comment, so the thread stays
   * one index range. Notifications fan out once per person (see notifyThread).
   */
  async addReply(viewerId: string, postId: string, commentId: string, text: string): Promise<{ comment: CommentView }> {
    const post = await this.requirePublished(postId);
    const body = this.validBody(text);
    const target = await this.prisma.postComment.findFirst({
      where: { id: commentId, postId, deletedAt: null },
      select: { id: true, authorId: true, parentId: true, parent: { select: { authorId: true, deletedAt: true } } },
    });
    if (!target || (target.parent && target.parent.deletedAt)) throw new NotFoundException('Comment not found.');
    const rootId = target.parentId ?? target.id;
    const rootAuthorId = target.parent?.authorId ?? target.authorId;

    const row = await this.prisma.postComment.create({
      data: { postId, authorId: viewerId, body, parentId: rootId },
      select: COMMENT_SELECT,
    });
    const notified = await this.notifyThread(post, viewerId, row.id, rootId, target.authorId, rootAuthorId, body);
    await this.notifyMentions(post, viewerId, row.id, body, notified);
    return { comment: toCommentView(row, viewerId) };
  }

  async addComment(viewerId: string, postId: string, text: string): Promise<{ comment: CommentView }> {
    const post = await this.requirePublished(postId);
    const body = this.validBody(text);
    const row = await this.prisma.postComment.create({
      data: { postId, authorId: viewerId, body },
      select: COMMENT_SELECT,
    });
    // Each comment is its own event, so the author hears about every one.
    await this.notifyPostAuthor(post, viewerId, NotificationType.COMMENT, 'New review on your post', row.id, previewOf(body));
    await this.notifyMentions(post, viewerId, row.id, body);
    return { comment: toCommentView(row, viewerId) };
  }

  private validBody(text: string): string {
    const body = (text ?? '').trim();
    if (body.length === 0) throw new BadRequestException('Write something before posting.');
    if (body.length > COMMENT_MAX) {
      throw new BadRequestException(`A comment can be at most ${COMMENT_MAX} characters.`);
    }
    return body;
  }

  /** A person deletes only their own comment. Replies to it stay under it. */
  async deleteComment(viewerId: string, postId: string, commentId: string): Promise<void> {
    const row = await this.prisma.postComment.findFirst({
      where: { id: commentId, postId, deletedAt: null },
      select: { authorId: true, parentId: true },
    });
    if (!row) throw new NotFoundException('Comment not found.');
    if (row.authorId !== viewerId) throw new ForbiddenException('You can delete only your own comment.');
    const now = new Date();
    if (row.parentId) {
      await this.prisma.postComment.update({ where: { id: commentId }, data: { deletedAt: now } });
      return;
    }
    // A top-level comment hides its whole thread: replies to it are soft-deleted
    // in the same transaction, so the post's comment count (a trigger on
    // deleted_at) never counts replies nobody can reach.
    await this.prisma.$transaction([
      this.prisma.postComment.update({ where: { id: commentId }, data: { deletedAt: now } }),
      this.prisma.postComment.updateMany({ where: { parentId: commentId, deletedAt: null }, data: { deletedAt: now } }),
    ]);
  }

  /**
   * Rows to what the web shows, with two extra queries for the whole page
   * (never one per comment): who each reply answers, and which "@handles" are
   * real people the reader may reach (active, not in a block with the reader).
   */
  private async views(rows: CommentRow[], viewerId: string): Promise<CommentView[]> {
    const replyToIds = [...new Set(rows.map((r) => r.replyToUserId).filter((id): id is string => Boolean(id)))];
    const handles = [...new Set(rows.flatMap((r) => (r.deletedAt ? [] : mentionHandles(r.body))))];
    const [replyTo, reachable] = await Promise.all([
      replyToIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: replyToIds } },
            select: { id: true, username: true, fullName: true },
          })
        : Promise.resolve([] as { id: string; username: string | null; fullName: string }[]),
      handles.length ? this.reachableUsernames(handles, viewerId) : Promise.resolve(new Set<string>()),
    ]);
    const replyToById = new Map(replyTo.map((u) => [u.id, u]));
    return rows.map((r) => {
      const to = r.replyToUserId ? replyToById.get(r.replyToUserId) : undefined;
      const deleted = Boolean(r.deletedAt);
      return {
        id: r.id,
        body: deleted ? '' : r.body,
        createdAt: r.createdAt,
        author: deleted
          ? { displayName: 'Deleted review', avatarUrl: null, username: null }
          : { displayName: r.author.fullName, avatarUrl: r.author.avatarUrl ?? null, username: r.author.username || null },
        mine: !deleted && r.authorId === viewerId,
        parentId: r.parentId,
        rootId: r.rootId,
        replyCount: r.rootId ? 0 : r.replyCount,
        replyTo: to?.username ? { username: to.username, displayName: to.fullName } : null,
        mentions: deleted ? [] : mentionHandles(r.body).filter((handle) => reachable.has(handle)),
        deleted,
      };
    });
  }

  /** Of these usernames, the active accounts not in a block with `viewerId`. */
  private async reachableUsernames(handles: string[], viewerId: string): Promise<Set<string>> {
    const people = await this.prisma.user.findMany({
      where: {
        username: { in: handles },
        deletedAt: null,
        accountState: 'active',
        NOT: {
          OR: [
            { connectionsSent: { some: { addresseeId: viewerId, status: 'blocked' } } },
            { connectionsReceived: { some: { requesterId: viewerId, status: 'blocked' } } },
          ],
        },
      },
      select: { username: true },
    });
    return new Set(people.map((p) => p.username).filter((u): u is string => Boolean(u)));
  }

  private async requirePublished(postId: string): Promise<{ id: string; authorId: string; title: string | null }> {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null },
      select: { id: true, authorId: true, title: true },
    });
    if (!post) throw new NotFoundException('Post not found.');
    return post;
  }

  /** A block in either direction (same definition as profile/search privacy). */
  private async blockedEitherWay(a: string, b: string): Promise<boolean> {
    const row = await this.prisma.userConnection.findFirst({
      where: {
        status: 'blocked',
        OR: [
          { requesterId: a, addresseeId: b },
          { requesterId: b, addresseeId: a },
        ],
      },
      select: { id: true },
    });
    return row !== null;
  }

  /**
   * "@username" in a review tells that person. At most 5 people per review, never the writer,
   * never the post's author (they already hear about the review), and never someone in a block
   * with the writer. A failure never fails the review.
   */
  private async notifyMentions(
    post: { id: string; authorId: string },
    writerId: string,
    commentId: string,
    body: string,
    alreadyNotified: ReadonlySet<string> = new Set(),
  ): Promise<void> {
    if (!this.notifications) return;
    const handles = mentionHandles(body).slice(0, MENTIONS_MAX);
    if (handles.length === 0) return;
    try {
      const people = await this.prisma.user.findMany({
        where: {
          username: { in: handles },
          deletedAt: null,
          accountState: 'active',
          id: { notIn: [writerId, post.authorId, ...alreadyNotified] },
          NOT: {
            OR: [
              { connectionsSent: { some: { addresseeId: writerId, status: 'blocked' } } },
              { connectionsReceived: { some: { requesterId: writerId, status: 'blocked' } } },
            ],
          },
        },
        select: { id: true },
      });
      for (const person of people) {
        await this.notifications.write({
          userId: person.id,
          type: NotificationType.MENTION,
          title: 'You were mentioned in a review',
          body: previewOf(body),
          actorId: writerId,
          entityType: 'post',
          entityId: post.id,
          eventId: this.notifications.eventIdFor('mention', commentId, person.id),
        });
      }
    } catch (error) {
      this.logger.warn(`notification.mention.failed post=${post.id} reason=${(error as Error).message.slice(0, 80)}`);
    }
  }

  /**
   * Who hears about a reply, each person at most once, in this order (the
   * first reason wins the wording):
   *   1. the author of the comment replied to
   *   2. the author of the top-level comment
   *   3. the post's author
   *   4. authors of the newest THREAD_SCAN replies, at most THREAD_NOTIFY_MAX
   * Never the writer, never someone in a block with the writer, never a
   * deleted or inactive account. One batched write; the event id is per
   * (reply, recipient), so a retry is a no-op. Returns everyone considered,
   * so the mention pass skips them. A failure never fails the reply.
   */
  private async notifyThread(
    post: { id: string; authorId: string; title: string | null },
    writerId: string,
    replyId: string,
    rootId: string,
    repliedToAuthorId: string,
    rootAuthorId: string,
    body: string,
  ): Promise<Set<string>> {
    const considered = new Set<string>();
    if (!this.notifications) return considered;
    const notifications = this.notifications;
    try {
      const reasons = new Map<string, string>();
      const add = (userId: string, title: string) => {
        if (userId !== writerId && !reasons.has(userId)) reasons.set(userId, title);
      };
      add(repliedToAuthorId, 'Someone replied to your review');
      add(rootAuthorId, 'New reply in a thread you started');
      add(post.authorId, 'New reply on your post');

      const recent = await this.prisma.postComment.findMany({
        where: { parentId: rootId, deletedAt: null, id: { not: replyId } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: THREAD_SCAN,
        select: { authorId: true },
      });
      let participants = 0;
      for (const { authorId } of recent) {
        if (participants >= THREAD_NOTIFY_MAX) break;
        if (authorId === writerId || reasons.has(authorId)) continue;
        reasons.set(authorId, 'New reply in a thread you joined');
        participants++;
      }
      for (const id of reasons.keys()) considered.add(id);
      if (reasons.size === 0) return considered;

      const reachable = await this.prisma.user.findMany({
        where: {
          id: { in: [...reasons.keys()] },
          deletedAt: null,
          accountState: 'active',
          NOT: {
            OR: [
              { connectionsSent: { some: { addresseeId: writerId, status: 'blocked' } } },
              { connectionsReceived: { some: { requesterId: writerId, status: 'blocked' } } },
            ],
          },
        },
        select: { id: true },
      });
      const preview = previewOf(body);
      await notifications.writeMany(
        reachable.map(({ id }) => ({
          userId: id,
          type: NotificationType.COMMENT_REPLY,
          title: reasons.get(id)!,
          body: preview,
          actorId: writerId,
          entityType: 'post',
          entityId: post.id,
          eventId: notifications.eventIdFor(NotificationType.COMMENT_REPLY, replyId, id),
        })),
      );
    } catch (error) {
      this.logger.warn(`notification.reply.failed post=${post.id} reason=${(error as Error).message.slice(0, 80)}`);
    }
    return considered;
  }

  private async notifyPostAuthor(
    post: { id: string; authorId: string; title: string | null },
    actorId: string,
    type: string,
    title: string,
    discriminator?: string,
    preview?: string,
  ): Promise<void> {
    if (!this.notifications || post.authorId === actorId) return;
    // E.2: a blocked relationship is hidden both ways — the blocker must not
    // receive notifications quoting the blocked person (or the blocked person's
    // activity on the blocker's post). The like/comment itself still stands.
    if (await this.blockedEitherWay(actorId, post.authorId)) return;
    try {
      await this.notifications.write({
        userId: post.authorId,
        type,
        title,
        // A comment shows its own words; a like shows which post.
        body: preview ?? post.title ?? undefined,
        actorId,
        entityType: 'post',
        entityId: post.id,
        // A like is one event per person and post, however often it is toggled.
        // A comment adds its own id, so a second comment still notifies.
        eventId: this.notifications.eventIdFor(...[type, post.id, actorId, discriminator].filter((part): part is string => Boolean(part))),
      });
    } catch (error) {
      // The like or comment is already saved; a notification problem must not fail it.
      this.logger.warn(`notification.engagement.failed type=${type} post=${post.id} reason=${(error as Error).message.slice(0, 80)}`);
    }
  }
}
