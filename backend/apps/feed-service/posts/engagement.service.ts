import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { NotificationType } from '../../notification-service/notifications/notification-types';
import { canViewAudience, viewerScope } from './post-visibility';

/** An institution-only post cannot be reshared outside the institution. */
export const RESHARE_NOT_ALLOWED = 'This post is for the institution’s members only and cannot be reshared.';

/** The first words of a comment, on one line, for the notification preview. */
export function previewOf(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** What a reader types into the Apply tab of a job or internship opening. */
export interface ApplicationDetails {
  name: string;
  qualification?: string;
  experience?: string;
  message: string;
}

/** The details as one labelled block: stored as the application note and sent to the author. */
export function applicationDetailsText(details: ApplicationDetails, max = 2000): string {
  const lines = [
    `Name: ${details.name.trim()}`,
    details.qualification?.trim() ? `Qualification: ${details.qualification.trim()}` : null,
    details.experience?.trim() ? `Experience: ${details.experience.trim()}` : null,
    `Message: ${details.message.trim()}`,
  ].filter((line): line is string => line !== null);
  const text = lines.join('\n');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Most people one review can mention. */
const MENTIONS_MAX = 5;
/** Longest comment, same as the database column. */
const COMMENT_MAX = 1000;
/** Comments and replies per page; a client may ask for fewer, never more. */
export const COMMENT_PAGE = 20;
export const COMMENT_PAGE_MAX = 50;
/** How many people of one busy thread a reply wakes up (the post's author and
 * the person whose comment was answered are told as well). */
export const THREAD_NOTIFY_MAX = 20;
/** The page size a client may ask for in the comments list. */
export const COMMENTS_PAGE_MAX = COMMENT_PAGE_MAX;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The unique index said no: the same person applied to the same post twice. */
const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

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
  /** `verified` is the author's work-email tick. */
  author: { displayName: string; avatarUrl: string | null; username: string | null; verified: boolean };
  /** True when the reader wrote it, so the web can offer Delete. */
  mine: boolean;
  /** The comment this one answers; null for a top-level comment. */
  parentId: string | null;
  /** The top-level comment of the conversation; null for a top-level comment. */
  rootId: string | null;
  /** Live replies under a top-level comment (0 for a reply). */
  replyCount: number;
  /** Whose comment this answers, for "Replying to @username"; null for a top-level comment. */
  replyTo: { username: string; displayName: string } | null;
  /** The "@handles" in the body that are real, reachable accounts; only these become links. */
  mentions: string[];
  /** A deleted comment still shown because people replied to it; its body is empty. */
  deleted: boolean;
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
  author: { select: { fullName: true, avatarUrl: true, username: true, verificationBadge: true } },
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
  author: { fullName: string; avatarUrl: string | null; username: string | null; verificationBadge: boolean };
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
   * and how many likes and reshares those posts have received in all. The
   * connections they have are in there too, for the card that shows them.
   */
  async profileStats(userId: string): Promise<{ posts: number; likes: number; reshares: number; connections: number }> {
    const mine = { authorId: userId, status: 'published', deletedAt: null };
    const [posts, likes, reshares, connections] = await Promise.all([
      this.prisma.post.count({ where: mine }),
      this.prisma.postLike.count({ where: { post: mine } }),
      this.prisma.postReshare.count({ where: { post: mine } }),
      this.prisma.userConnection.count({
        where: {
          status: 'accepted',
          OR: [{ requesterId: userId }, { addresseeId: userId }],
        },
      }),
    ]);
    return { posts, likes, reshares, connections };
  }

  async statsOne(postId: string, viewerId: string): Promise<PostStats> {
    return (await this.statsFor([postId], viewerId)).get(postId) ?? { ...EMPTY };
  }

  async setLike(viewerId: string, postId: string, on: boolean): Promise<PostStats> {
    const post = await this.requirePublished(postId, viewerId);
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
    const post = await this.requirePublished(postId, viewerId);
    if (on) {
      // A reshare shows the post to the resharer's audience; an institution-only post stays inside.
      if (post.audience !== 'public') throw new BadRequestException(RESHARE_NOT_ALLOWED);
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
   * One page of a post's top-level comments, oldest first, each with its live
   * reply count (the replies themselves come from {@link replies}). A deleted
   * comment stays in the list, without its words, while replies hang under it.
   */
  async comments(
    viewerId: string,
    postId: string,
    cursor?: string,
    limit?: number,
  ): Promise<{ comments: CommentView[]; nextCursor: string | null }> {
    await this.requirePublished(postId, viewerId);
    const take = pageSize(limit);
    const after = decodeCursor(cursor);
    const rows = await this.prisma.postComment.findMany({
      where: {
        postId,
        rootId: null,
        AND: [
          { OR: [{ deletedAt: null }, { replyCount: { gt: 0 } }] },
          ...(after
            ? [{ OR: [{ createdAt: { gt: after.createdAt } }, { createdAt: after.createdAt, id: { gt: after.id } }] }]
            : []),
        ],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: take + 1,
      select: COMMENT_SELECT,
    });
    const page = rows.slice(0, take);
    const last = page[page.length - 1];
    return {
      comments: await this.views(page, viewerId),
      nextCursor: rows.length > take && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  /** One page of the replies in a conversation (under one top-level comment), oldest first. */
  async replies(
    viewerId: string,
    postId: string,
    commentId: string,
    cursor?: string,
    limit?: number,
  ): Promise<{ replies: CommentView[]; nextCursor: string | null }> {
    await this.requirePublished(postId, viewerId);
    const root = await this.prisma.postComment.findFirst({
      where: { id: commentId, postId, rootId: null },
      select: { id: true },
    });
    if (!root) throw new NotFoundException('Comment not found.');
    const take = pageSize(limit);
    const after = decodeCursor(cursor);
    const rows = await this.prisma.postComment.findMany({
      where: {
        rootId: root.id,
        deletedAt: null,
        ...(after
          ? { OR: [{ createdAt: { gt: after.createdAt } }, { createdAt: after.createdAt, id: { gt: after.id } }] }
          : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: take + 1,
      select: COMMENT_SELECT,
    });
    const page = rows.slice(0, take);
    const last = page[page.length - 1];
    return {
      replies: await this.views(page, viewerId),
      nextCursor: rows.length > take && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  /**
   * A top-level comment, or (with `parentId`) a reply to any live comment on
   * the same post. A reply joins the conversation of its parent's top-level
   * comment and names whom it answers. Replying to someone in a block with you
   * is refused, the same rule as everywhere else.
   */
  async addComment(
    viewerId: string,
    postId: string,
    text: string,
    parentId?: string | null,
  ): Promise<{ comment: CommentView }> {
    const post = await this.requirePublished(postId, viewerId);
    const body = (text ?? '').trim();
    if (body.length === 0) throw new BadRequestException('Write something before posting.');
    if (body.length > COMMENT_MAX) {
      throw new BadRequestException(`A comment can be at most ${COMMENT_MAX} characters.`);
    }

    let parent: { id: string; rootId: string | null; authorId: string } | null = null;
    if (parentId) {
      if (!UUID.test(parentId)) throw new BadRequestException('That comment cannot be replied to.');
      parent = await this.prisma.postComment.findFirst({
        where: { id: parentId, postId, deletedAt: null },
        select: { id: true, rootId: true, authorId: true },
      });
      if (!parent) throw new NotFoundException('The comment you are replying to is no longer there.');
      if (parent.authorId !== viewerId && (await this.blockedEitherWay(viewerId, parent.authorId))) {
        throw new ForbiddenException('You cannot reply to this person.');
      }
    }

    const row = await this.prisma.postComment.create({
      data: {
        postId,
        authorId: viewerId,
        body,
        parentId: parent?.id ?? null,
        rootId: parent ? (parent.rootId ?? parent.id) : null,
        replyToUserId: parent?.authorId ?? null,
      },
      select: COMMENT_SELECT,
    });

    // Each comment is its own event, so the author hears about every one.
    await this.notifyPostAuthor(post, viewerId, NotificationType.COMMENT, 'New review on your post', row.id, previewOf(body));
    const told = new Set<string>([post.authorId]);
    if (parent && !told.has(parent.authorId)) {
      await this.notifyReply(post, parent.authorId, viewerId, row.id, body);
      told.add(parent.authorId);
    }
    await this.notifyMentions(post, viewerId, row.id, body, told);
    const [view] = await this.views([row], viewerId);
    return { comment: view! };
  }

  /**
   * A reply to a comment. The reply is stored under the thread's top-level
   * comment (one level deep: a reply to a reply is stored under the same
   * root), and the thread hears about it: the person whose comment was
   * answered, the thread's starter, the post's author and the other people
   * of the thread - each of them once, with the first reason that applies.
   */
  async addReply(
    viewerId: string,
    postId: string,
    parentCommentId: string,
    text: string,
  ): Promise<{ comment: CommentView }> {
    const post = await this.requirePublished(postId, viewerId);
    const body = (text ?? '').trim();
    if (body.length === 0) throw new BadRequestException('Write something before posting.');
    if (body.length > COMMENT_MAX) {
      throw new BadRequestException(`A comment can be at most ${COMMENT_MAX} characters.`);
    }

    const answered = await this.prisma.postComment.findFirst({
      where: { id: parentCommentId, postId, deletedAt: null },
      select: { id: true, authorId: true, parentId: true },
    });
    if (!answered) throw new NotFoundException('Comment not found.');

    // The thread's top-level comment: a reply to a reply is stored under it.
    const rootId = answered.parentId ?? answered.id;
    const root =
      answered.parentId === null
        ? { id: answered.id, authorId: answered.authorId }
        : await this.prisma.postComment.findFirst({
            where: { id: answered.parentId, postId, deletedAt: null },
            select: { id: true, authorId: true },
          });
    if (!root) throw new NotFoundException('Comment not found.');

    const row = await this.prisma.postComment.create({
      data: {
        postId,
        authorId: viewerId,
        body,
        parentId: root.id,
        rootId: root.id,
        replyToUserId: answered.authorId,
      },
      select: COMMENT_SELECT,
    });

    // The other people of the thread, up to the cap.
    const participants = await this.prisma.postComment.findMany({
      where: { postId, parentId: root.id, deletedAt: null, id: { not: answered.id } },
      select: { authorId: true },
      take: THREAD_NOTIFY_MAX,
    });

    await this.notifyThread(post, viewerId, row.id, body, [
      { userId: answered.authorId, title: 'Someone replied to your review' },
      { userId: root.authorId, title: 'New reply in a thread you started' },
      { userId: post.authorId, title: 'New reply on your post' },
      ...participants.map((p) => ({ userId: p.authorId, title: 'New reply in a thread you started' })),
    ]);

    const [view] = await this.views([row], viewerId);
    return { comment: view! };
  }

  /**
   * Tells the people of a thread about a reply: each of them once, with the
   * first reason that applies to them, and never the writer. A failure here
   * never fails the reply itself.
   */
  private async notifyThread(
    post: { id: string; authorId: string },
    writerId: string,
    commentId: string,
    body: string,
    roles: Array<{ userId: string; title: string }>,
  ): Promise<void> {
    if (!this.notifications) return;
    const wanted = roles.filter((r) => r.userId !== writerId);
    if (wanted.length === 0) return;

    // Only the people who can be reached: a deleted person or one with a block
    // between them and the writer is left out.
    let reachable: Set<string>;
    try {
      const users = await this.prisma.user.findMany({
        where: { id: { in: [...new Set(wanted.map((r) => r.userId))] }, deletedAt: null },
        select: { id: true },
      });
      reachable = new Set(users.map((u) => u.id));
    } catch (error) {
      this.logger.warn(
        `notification.thread.failed post=${post.id} reason=${(error as Error).message.slice(0, 80)}`,
      );
      return;
    }

    const told = new Set<string>();
    const inputs: Array<{
      userId: string;
      type: string;
      title: string;
      body: string;
      actorId: string;
      entityType: string;
      entityId: string;
      eventId: string;
    }> = [];
    for (const role of wanted) {
      if (told.has(role.userId)) continue;
      if (!reachable.has(role.userId)) continue;
      told.add(role.userId);
      inputs.push({
        userId: role.userId,
        type: NotificationType.COMMENT_REPLY,
        title: role.title,
        body: previewOf(body),
        actorId: writerId,
        entityType: 'post',
        entityId: post.id,
        eventId: this.notifications.eventIdFor(NotificationType.COMMENT_REPLY, commentId, role.userId),
      });
    }
    if (inputs.length === 0) return;
    try {
      await this.notifications.writeMany(inputs);
    } catch (error) {
      this.logger.warn(
        `notification.thread.failed post=${post.id} reason=${(error as Error).message.slice(0, 80)}`,
      );
    }
  }

  /** A person deletes only their own comment. Replies to it stay under it. */
  async deleteComment(viewerId: string, postId: string, commentId: string): Promise<void> {
    const row = await this.prisma.postComment.findFirst({
      where: { id: commentId, postId, deletedAt: null },
      select: { authorId: true },
    });
    if (!row) throw new NotFoundException('Comment not found.');
    if (row.authorId !== viewerId) throw new ForbiddenException('You can delete only your own comment.');
    await this.prisma.postComment.update({ where: { id: commentId }, data: { deletedAt: new Date() } });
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
          ? { displayName: 'Deleted review', avatarUrl: null, username: null, verified: false }
          : {
              displayName: r.author.fullName,
              avatarUrl: r.author.avatarUrl ?? null,
              username: r.author.username || null,
              verified: r.author.verificationBadge,
            },
        mine: !deleted && r.authorId === viewerId,
        parentId: r.parentId,
        rootId: r.rootId,
        replyCount: r.rootId ? 0 : (r.replyCount ?? 0),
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

  /** A published post this viewer may read (the feed rule, incl. institution-only), or the same 404 as a missing one. */
  private async requirePublished(
    postId: string,
    viewerId: string,
  ): Promise<{ id: string; authorId: string; title: string | null; postType: string; accountType: string; audience: string }> {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null },
      select: { id: true, authorId: true, title: true, postType: true, accountType: true, accountId: true, audience: true },
    });
    if (!post || !canViewAudience(await viewerScope(this.prisma, viewerId), post)) {
      throw new NotFoundException('Post not found.');
    }
    return post;
  }

  /**
   * A person applies to a job or internship opening.
   *
   * The post's author hears that someone is interested, and the applicant gets
   * a confirmation of their own request. One application per person per post:
   * a second click finds the row that is already there, answers that the
   * request is in, and sends no second notification.
   */
  async applyToPost(viewerId: string, postId: string): Promise<{ applied: boolean; alreadyApplied: boolean }> {
    const post = await this.requirePublished(postId, viewerId);
    if (post.postType !== 'job_opening' && post.postType !== 'internship_opening') {
      throw new BadRequestException('This post is not an opening you can apply to.');
    }
    // An organisation's or institution's post takes the full application
    // (resume + note, reviewed by the page admin: ApplicationsService). The
    // one-click Apply is for openings posted by individuals only, so the two
    // never compete for the same post in the shared post_applications table.
    if (post.accountType !== 'individual') {
      throw new BadRequestException('Apply to this post with your resume from the post itself.');
    }
    if (post.authorId === viewerId) {
      throw new BadRequestException('This is your own post.');
    }

    const existing = await this.prisma.postApplication.findUnique({
      where: { postId_applicantId: { postId, applicantId: viewerId } },
      select: { id: true },
    });
    if (existing) return { applied: true, alreadyApplied: true };

    try {
      // Same row shape as a full application, without a note.
      await this.prisma.postApplication.create({ data: { postId, applicantId: viewerId, status: 'submitted' } });
    } catch (error) {
      // Two clicks at the same moment: the second one loses the unique index.
      if (isUniqueViolation(error)) return { applied: true, alreadyApplied: true };
      throw error;
    }

    await this.notifyApplication(post, viewerId);
    return { applied: true, alreadyApplied: false };
  }

  /** The posts of this page the viewer has already applied to. */
  async appliedPosts(viewerId: string, postIds: string[]): Promise<Set<string>> {
    if (postIds.length === 0) return new Set();
    const rows = await this.prisma.postApplication.findMany({
      where: { applicantId: viewerId, postId: { in: postIds } },
      select: { postId: true },
    });
    return new Set(rows.map((r) => r.postId));
  }

  /**
   * The Apply tab of a job or internship opening: the reader sends their name,
   * qualification, experience and message, and the author's notification carries
   * all of it. Unlike the one-click Apply this accepts both individual and
   * organisation/institution posts, and stores the details as the note on the
   * same one-application-per-person row.
   */
  async applyWithDetails(
    viewerId: string,
    postId: string,
    details: ApplicationDetails,
  ): Promise<{ applied: boolean; alreadyApplied: boolean }> {
    const post = await this.requirePublished(postId, viewerId);
    if (post.postType !== 'job_opening' && post.postType !== 'internship_opening') {
      throw new BadRequestException('This post is not an opening you can apply to.');
    }
    if (post.authorId === viewerId) throw new BadRequestException('This is your own post.');

    const existing = await this.prisma.postApplication.findUnique({
      where: { postId_applicantId: { postId, applicantId: viewerId } },
      select: { id: true },
    });
    if (existing) return { applied: true, alreadyApplied: true };

    const note = applicationDetailsText(details);
    try {
      await this.prisma.postApplication.create({
        data: { postId, applicantId: viewerId, status: 'submitted', note },
      });
    } catch (error) {
      if (isUniqueViolation(error)) return { applied: true, alreadyApplied: true };
      throw error;
    }

    await this.notifyApplication(post, viewerId, applicationDetailsText(details, 1000));
    return { applied: true, alreadyApplied: false };
  }

  /** The post's author hears about the application; the applicant is told it went through. */
  private async notifyApplication(
    post: { id: string; authorId: string; title: string | null },
    applicantId: string,
    authorBody?: string,
  ): Promise<void> {
    if (!this.notifications) return;
    const title = post.title ?? 'the post';
    try {
      await this.notifications.write({
        userId: post.authorId,
        type: NotificationType.APPLICATION_REQUEST,
        title: 'Someone is interested in applying to your post',
        body: authorBody ?? previewOf(title),
        actorId: applicantId,
        entityType: 'post',
        entityId: post.id,
        eventId: this.notifications.eventIdFor(NotificationType.APPLICATION_REQUEST, post.id, applicantId),
      });
    } catch (error) {
      this.logger.warn(
        `notification.application.failed post=${post.id} reason=${(error as Error).message.slice(0, 80)}`,
      );
    }
    try {
      await this.notifications.write({
        userId: applicantId,
        type: NotificationType.APPLICATION_REQUEST,
        title: 'Application request sent',
        body: previewOf(title),
        entityType: 'post',
        entityId: post.id,
        eventId: this.notifications.eventIdFor(NotificationType.APPLICATION_REQUEST, post.id, applicantId, 'sent'),
      });
    } catch (error) {
      this.logger.warn(
        `notification.application.confirmation.failed post=${post.id} reason=${(error as Error).message.slice(0, 80)}`,
      );
    }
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
  /**
   * "@username" in a review tells that person. At most 5 people per review, never the writer,
   * never someone already told about this comment (the post's author, the person replied to),
   * and never someone in a block with the writer. A failure never fails the review.
   */
  private async notifyMentions(
    post: { id: string; authorId: string },
    writerId: string,
    commentId: string,
    body: string,
    alreadyTold: ReadonlySet<string> = new Set(),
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
          id: { notIn: [writerId, ...alreadyTold] },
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

  /** "Someone replied to your review": the parent comment's author, never yourself, never across a block. */
  private async notifyReply(
    post: { id: string },
    parentAuthorId: string,
    writerId: string,
    commentId: string,
    body: string,
  ): Promise<void> {
    if (!this.notifications || parentAuthorId === writerId) return;
    if (await this.blockedEitherWay(writerId, parentAuthorId)) return;
    try {
      await this.notifications.write({
        userId: parentAuthorId,
        type: NotificationType.COMMENT_REPLY,
        title: 'New reply to your review',
        body: previewOf(body),
        actorId: writerId,
        entityType: 'post',
        entityId: post.id,
        eventId: this.notifications.eventIdFor(NotificationType.COMMENT_REPLY, commentId, parentAuthorId),
      });
    } catch (error) {
      this.logger.warn(`notification.reply.failed post=${post.id} reason=${(error as Error).message.slice(0, 80)}`);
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
