import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import {
  PostAttachmentsService,
  type AttachmentView,
} from '../post/attachments/post-attachments.service';
import { POST_TYPES, type PostDomainId } from './post-types.constants';

/**
 * M2-5-PST-09: the feed of published posts. A published post is readable by
 * every signed-in member, whoever wrote it; drafts stay private through the
 * drafts routes. The response carries no contact data and no internal account
 * identifiers.
 */

/** Most posts one feed page may return. Same cap as every other list route. */
export const FEED_MAX_LIMIT = 50;

/** Longest body an item keeps; the full body only comes back per post. */
const EXCERPT_MAX = 280;

export interface FeedAuthor {
  /** The person's name, or the organisation's / institution's display name. */
  displayName: string;
  /** Profile picture of a person; null for an organisation or institution. */
  avatarUrl: string | null;
}

export interface FeedItem {
  id: string;
  postType: string;
  accountType: string;
  title: string | null;
  /** Body shortened for the list; the full body is in the single-post read. */
  excerpt: string | null;
  /** Tags as saved (a list or the comma-joined string the create page writes). */
  tags: string[] | string | null;
  publishedAt: Date;
  author: FeedAuthor;
}

export interface FeedDetail extends Omit<FeedItem, 'excerpt'> {
  body: string | null;
  attachments: AttachmentView[];
}

/** Feed visibility is decided here and only here (M2-5-PST-09).
 *
 * Today's rule, verbatim: every signed-in member may read every published,
 * not-deleted post; no draft is readable through the feed routes. When the
 * product answers the open questions below, the change happens in this one
 * function and nowhere else.
 *
 * Open product questions (deliberately unanswered here):
 * - everyone vs connections only
 * - do profile privacy settings (profile_visibility) apply to posts
 * - any ranking beyond newest-first (published_at desc)
 * - hide/report/delete handling beyond the poster's own discard-a-draft
 * - are organisation/institution posts labelled with the body's name (they
 *   are, with the body's display name - see accountsFor)
 * - can anonymous visitors see published posts (today: no session, no feed)
 */
export function canViewPublished(
  _viewerUserId: string,
  post: { status: string; deletedAt: Date | null },
): boolean {
  return post.status === 'published' && post.deletedAt === null;
}

const bodyToExcerpt = (body: string | null): string | null =>
  body === null ? null : body.length <= EXCERPT_MAX ? body : `${body.slice(0, EXCERPT_MAX)}…`;

/** The types one domain holds, straight from the catalog. */
const typesOfDomain = (domain: PostDomainId): string[] =>
  POST_TYPES.filter((t) => t.domain === domain).map((t) => t.id);

@Injectable()
export class FeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attachments: PostAttachmentsService,
  ) {}

  async page(options: {
    limit?: number;
    offset?: number;
    domain?: string;
    type?: string;
  }): Promise<{ posts: FeedItem[]; total: number }> {
    const where = {
      status: 'published' as const,
      deletedAt: null,
      ...(options.type
        ? { postType: options.type }
        : options.domain
          ? { postType: { in: typesOfDomain(options.domain as PostDomainId) } }
          : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.post.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        take: Math.min(Math.max(options.limit ?? 20, 1), FEED_MAX_LIMIT),
        skip: Math.max(options.offset ?? 0, 0),
        select: {
          id: true,
          postType: true,
          accountType: true,
          accountId: true,
          title: true,
          body: true,
          details: true,
          publishedAt: true,
          author: { select: { fullName: true, avatarUrl: true } },
        },
      }),
      this.prisma.post.count({ where }),
    ]);

    const accounts = await this.accountsFor(rows);
    return {
      posts: rows.map((row) => ({
        id: row.id,
        postType: row.postType,
        accountType: row.accountType,
        title: row.title,
        excerpt: bodyToExcerpt(row.body),
        // Deliberately the saved value, not a normalised copy: the web reads
        // it with tagsOf(), which already handles the list and the
        // comma-joined string the create page writes.
        tags: (row.details as { tags?: string[] | string } | null)?.tags ?? null,
        // The database CHECK forces a published post to carry published_at,
        // and the where clause only takes published rows.
        publishedAt: row.publishedAt as Date,
        author: accounts.get(row.accountId) ?? {
          displayName: row.author.fullName,
          avatarUrl: row.author.avatarUrl ?? null,
        },
      })),
      total,
    };
  }

  /** One published post, or 404 - also for a draft, whoever owns it. */
  async detail(
    _viewerUserId: string,
    postId: string,
  ): Promise<{ post: FeedDetail }> {
    const row = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: {
        id: true,
        postType: true,
        accountType: true,
        accountId: true,
        status: true,
        deletedAt: true,
        title: true,
        body: true,
        details: true,
        publishedAt: true,
        author: { select: { fullName: true, avatarUrl: true } },
      },
    });
    if (!row || !canViewPublished('', row)) {
      // The same text for "no such post", "it is a draft" and "it was
      // deleted", so a post id cannot be probed. A reader gets their own
      // drafts through GET /api/posts/:postId, not here.
      throw new NotFoundException('Post not found.');
    }

    const accounts = await this.accountsFor([row]);
    return {
      post: {
        id: row.id,
        postType: row.postType,
        accountType: row.accountType,
        title: row.title,
        body: row.body,
        tags: (row.details as { tags?: string[] | string } | null)?.tags ?? null,
        // Same CHECK: a published row has a publish time.
        publishedAt: row.publishedAt as Date,
        author: accounts.get(row.accountId) ?? {
          displayName: row.author.fullName,
          avatarUrl: row.author.avatarUrl ?? null,
        },
        // Metadata only, with the scan status; the file itself comes from
        // downloadForFeed, clean files only.
        attachments: await this.attachments.listForFeed(postId),
      },
    };
  }

  /**
   * A published post's attachment, for a signed-in reader. The post must be a
   * published one (the same 404 otherwise) and the file must have scanned
   * clean; the correctness of "clean" lives in the attachments service.
   */
  async downloadAttachment(
    viewerUserId: string,
    postId: string,
    attachmentId: string,
  ) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: { status: true, deletedAt: true },
    });
    if (!post || !canViewPublished(viewerUserId, post)) {
      throw new NotFoundException('Post not found.');
    }
    return this.attachments.downloadForFeed(postId, attachmentId);
  }

  /**
   * Display names for the posting accounts. An organisation or institution's
   * post answers with the body's name, never the person who pressed publish;
   * the author (person) is kept only as the fallback picture/name for an
   * individual account.
   */
  private async accountsFor(
    posts: { accountType: string; accountId: string; author: { fullName: string; avatarUrl: string | null } }[],
  ): Promise<Map<string, FeedAuthor>> {
    const individuals = new Set<string>();
    const organisations = new Set<string>();
    const institutions = new Set<string>();
    for (const post of posts) {
      if (post.accountType === 'organization') organisations.add(post.accountId);
      else if (post.accountType === 'institution') institutions.add(post.accountId);
      else individuals.add(post.accountId);
    }

    const [users, orgRows, instRows] = await Promise.all([
      individuals.size
        ? this.prisma.user.findMany({
            where: { id: { in: [...individuals] } },
            select: { id: true, fullName: true, avatarUrl: true },
          })
        : Promise.resolve([]),
      organisations.size
        ? this.prisma.organization.findMany({
            where: { id: { in: [...organisations] } },
            select: { id: true, legalName: true },
          })
        : Promise.resolve([]),
      institutions.size
        ? this.prisma.institution.findMany({
            where: { institutionId: { in: [...institutions] } },
            select: { institutionId: true, name: true },
          })
        : Promise.resolve([]),
    ]);

    const map = new Map<string, FeedAuthor>();
    for (const user of users) {
      map.set(user.id, { displayName: user.fullName, avatarUrl: user.avatarUrl ?? null });
    }
    for (const org of orgRows) {
      map.set(org.id, { displayName: org.legalName, avatarUrl: null });
    }
    for (const inst of instRows) {
      map.set(inst.institutionId, { displayName: inst.name, avatarUrl: null });
    }
    return map;
  }
}
