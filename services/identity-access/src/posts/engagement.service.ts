import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

/** Longest comment, same as the database column. */
export const COMMENT_MAX = 1000;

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
  author: { displayName: string; avatarUrl: string | null };
  /** True when the reader wrote it, so the web can offer Delete. */
  mine: boolean;
}

const EMPTY: PostStats = { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false };

/**
 * Likes, reshares and comments on published posts. Everything a reader does
 * here is allowed on any post the feed can show them; a draft or deleted post
 * answers 404 the same way the feed does, so ids cannot be probed.
 */
@Injectable()
export class EngagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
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
      // Notify the post owner (not the liker themself).
      if (post.accountId !== viewerId) {
        await this.notifications.create({
          recipientId: post.accountId,
          actorId: viewerId,
          type: 'like',
          postId,
        });
      }
    } else {
      await this.prisma.postLike.deleteMany({ where: { postId, userId: viewerId } });
    }
    return this.statsOne(postId, viewerId);
  }

  async setReshare(viewerId: string, postId: string, on: boolean): Promise<PostStats> {
    const post = await this.requirePublished(postId);
    if (on) {
      await this.prisma.postReshare.upsert({
        where: { postId_userId: { postId, userId: viewerId } },
        create: { postId, userId: viewerId },
        update: {},
      });
      if (post.accountId !== viewerId) {
        await this.notifications.create({
          recipientId: post.accountId,
          actorId: viewerId,
          type: 'reshare',
          postId,
        });
      }
    } else {
      await this.prisma.postReshare.deleteMany({ where: { postId, userId: viewerId } });
    }
    return this.statsOne(postId, viewerId);
  }

  async comments(viewerId: string, postId: string): Promise<{ comments: CommentView[] }> {
    await this.requirePublished(postId);
    const rows = await this.prisma.postComment.findMany({
      where: { postId, deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 200,
      select: {
        id: true,
        body: true,
        createdAt: true,
        authorId: true,
        author: { select: { fullName: true, avatarUrl: true } },
      },
    });
    return {
      comments: rows.map((r) => ({
        id: r.id,
        body: r.body,
        createdAt: r.createdAt,
        author: { displayName: r.author.fullName, avatarUrl: r.author.avatarUrl ?? null },
        mine: r.authorId === viewerId,
      })),
    };
  }

  async addComment(viewerId: string, postId: string, text: string): Promise<{ comment: CommentView }> {
    const post = await this.requirePublished(postId);
    const body = (text ?? '').trim();
    if (body.length === 0) throw new BadRequestException('Write something before posting.');
    if (body.length > COMMENT_MAX) {
      throw new BadRequestException(`A comment can be at most ${COMMENT_MAX} characters.`);
    }
    const row = await this.prisma.postComment.create({
      data: { postId, authorId: viewerId, body },
      select: {
        id: true,
        body: true,
        createdAt: true,
        author: { select: { fullName: true, avatarUrl: true } },
      },
    });
    // Notify the post owner (not the commenter themself).
    if (post.accountId !== viewerId) {
      await this.notifications.create({
        recipientId: post.accountId,
        actorId: viewerId,
        type: 'comment',
        postId,
      });
    }
    return {
      comment: {
        id: row.id,
        body: row.body,
        createdAt: row.createdAt,
        author: { displayName: row.author.fullName, avatarUrl: row.author.avatarUrl ?? null },
        mine: true,
      },
    };
  }

  /** A person deletes only their own comment. */
  async deleteComment(viewerId: string, postId: string, commentId: string): Promise<void> {
    const row = await this.prisma.postComment.findFirst({
      where: { id: commentId, postId, deletedAt: null },
      select: { authorId: true },
    });
    if (!row) throw new NotFoundException('Comment not found.');
    if (row.authorId !== viewerId) throw new ForbiddenException('You can delete only your own comment.');
    await this.prisma.postComment.update({ where: { id: commentId }, data: { deletedAt: new Date() } });
  }

  private async requirePublished(postId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null },
      select: { id: true, accountId: true, authorId: true },
    });
    if (!post) throw new NotFoundException('Post not found.');
    return post;
  }
}
