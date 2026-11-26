import { Injectable } from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { bodyToExcerpt, publicDetails } from './feed.service';
import { visiblePostSql, viewerScope } from './post-visibility';

/**
 * "My activity" on a person's own profile: what they did on I2HUB, newest
 * first. It is the person's own log and nobody else's: the only input is the
 * signed-in user's id, taken from the session, so there is no way to ask for
 * another person's activity.
 *
 * Posts they published, and posts they liked, reshared or commented on. A post
 * that has since been deleted or unpublished is left out, so the log never
 * shows a title the person can no longer open.
 */

/** Most rows one call may return. Same cap as every other list route. */
export const ACTIVITY_MAX_LIMIT = 50;
export const ACTIVITY_DEFAULT_LIMIT = 20;

export type ActivityKind = 'published' | 'liked' | 'reshared' | 'commented';

export interface ActivityItem {
  kind: ActivityKind;
  postId: string;
  title: string | null;
  postType: string;
  at: Date;
  /** Only on the person's own published posts (?kind=published): the short description. */
  excerpt?: string | null;
  /** Only on the person's own published posts: the type-specific fields they filled in, as short text. */
  details?: Record<string, string>;
}

interface Row {
  kind: ActivityKind;
  post_id: string;
  title: string | null;
  post_type: string;
  at: Date;
}

export const clampActivityLimit = (limit?: number): number =>
  Math.min(Math.max(Number.isFinite(limit) ? Math.trunc(limit as number) : ACTIVITY_DEFAULT_LIMIT, 1), ACTIVITY_MAX_LIMIT);

@Injectable()
export class ActivityService {
  constructor(private readonly prisma: PrismaService) {}

  /** Only the posts the person published, newest first (the "posted on I2HUB" part of a resume). */
  async published(userId: string, limit?: number): Promise<{ items: ActivityItem[] }> {
    const rows = await this.prisma.post.findMany({
      where: { authorId: userId, status: 'published', deletedAt: null },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: clampActivityLimit(limit),
      select: { id: true, title: true, postType: true, publishedAt: true, body: true, details: true },
    });
    return {
      items: rows.map((r) => ({
        kind: 'published' as const,
        postId: r.id,
        title: r.title,
        postType: r.postType,
        // The database CHECK forces a published post to carry published_at.
        at: r.publishedAt as Date,
        // The same short text and plain-text fields every other member already sees in the feed.
        excerpt: bodyToExcerpt(r.body),
        details: publicDetails(r.details),
      })),
    };
  }

  /**
   * Each kind is read newest-first with its own LIMIT (so it is an index range
   * scan, see the user_activity_indexes migration) and the few rows are merged
   * and cut to the limit. A comment-heavy person cannot push their posts out of
   * the log, and no source is ever read whole.
   */
  async recent(userId: string, limit?: number): Promise<{ items: ActivityItem[] }> {
    const n = clampActivityLimit(limit);
    // Someone else's institution-only post leaves the log once the person may no longer read it.
    const visible = visiblePostSql(await viewerScope(this.prisma, userId), Prisma.sql);
    const rows = await this.prisma.$queryRaw<Row[]>`
      (SELECT 'published' AS kind, p.id AS post_id, p.title, p.post_type, p.published_at AS at
         FROM posts p
        WHERE p.author_id = ${userId}::uuid AND p.status = 'published' AND p.deleted_at IS NULL
        ORDER BY p.published_at DESC LIMIT ${n})
      UNION ALL
      (SELECT 'liked', p.id, p.title, p.post_type, l.created_at
         FROM post_likes l JOIN posts p ON p.id = l.post_id
        WHERE l.user_id = ${userId}::uuid AND p.status = 'published' AND p.deleted_at IS NULL AND ${visible}
        ORDER BY l.created_at DESC LIMIT ${n})
      UNION ALL
      (SELECT 'reshared', p.id, p.title, p.post_type, r.created_at
         FROM post_reshares r JOIN posts p ON p.id = r.post_id
        WHERE r.user_id = ${userId}::uuid AND p.status = 'published' AND p.deleted_at IS NULL AND ${visible}
        ORDER BY r.created_at DESC LIMIT ${n})
      UNION ALL
      (SELECT 'commented', p.id, p.title, p.post_type, c.created_at
         FROM post_comments c JOIN posts p ON p.id = c.post_id
        WHERE c.author_id = ${userId}::uuid AND c.deleted_at IS NULL
          AND p.status = 'published' AND p.deleted_at IS NULL AND ${visible}
        ORDER BY c.created_at DESC LIMIT ${n})
      ORDER BY at DESC, post_id DESC
      LIMIT ${n}`;

    return {
      items: rows.map((r) => ({
        kind: r.kind,
        postId: r.post_id,
        title: r.title,
        postType: r.post_type,
        at: r.at,
      })),
    };
  }
}
