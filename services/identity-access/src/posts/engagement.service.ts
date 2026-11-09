import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/notification-types';

/** The first words of a comment, on one line, for the notification preview. */
export function previewOf(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** Longest comment, same as the database column. */
export /** Most people one review can mention. */
const MENTIONS_MAX = 5;
const COMMENT_MAX = 1000;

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
    // Each comment is its own event, so the author hears about every one.
    await this.notifyPostAuthor(post, viewerId, NotificationType.COMMENT, 'New review on your post', row.id, previewOf(body));
    await this.notifyMentions(post, viewerId, row.id, body);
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
  private async notifyMentions(post: { id: string; authorId: string }, writerId: string, commentId: string, body: string): Promise<void> {
    if (!this.notifications) return;
    const handles = [...new Set([...body.toLowerCase().matchAll(/(?:^|[^a-z0-9._])@([a-z][a-z0-9._]{2,29})/g)].map((m) => m[1]!))].slice(0, MENTIONS_MAX);
    if (handles.length === 0) return;
    try {
      const people = await this.prisma.user.findMany({
        where: {
          username: { in: handles },
          deletedAt: null,
          accountState: 'active',
          id: { notIn: [writerId, post.authorId] },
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
