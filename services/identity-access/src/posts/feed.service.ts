import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import {
  PostAttachmentsService,
  type AttachmentView,
} from '../post/attachments/post-attachments.service';
import { EngagementService, type PostStats } from './engagement.service';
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
  /**
   * The type-specific fields the author filled in (company, stipend, deadline,
   * ...), as short text. Which keys mean what is described by the web's post
   * schema; the server only passes the author's own published text through.
   */
  details: Record<string, string>;
  /** Likes, comments and reshares, and what the reader did. */
  stats: PostStats;
  /** How many files the post has attached. */
  attachmentCount: number;
  /** The attachment to show as the card's picture (a clean PNG or JPG), or null. */
  coverId: string | null;
}

export interface FeedDetail extends Omit<FeedItem, 'excerpt' | 'attachmentCount' | 'coverId'> {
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

/** Longest value one detail keeps, and most keys one post may carry through. */
const DETAIL_VALUE_MAX = 300;
const DETAIL_KEYS_MAX = 30;

/**
 * The author's type-specific details as plain short text. Tags travel in their
 * own field; anything that is not text, and anything oversized, is left out so
 * a strange saved value can never reach another member's screen.
 */
export function publicDetails(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (key === 'tags' || key === 'fields' || typeof value !== 'string') continue;
    const text = value.trim();
    if (!text) continue;
    out[key] = text.slice(0, DETAIL_VALUE_MAX);
    if (Object.keys(out).length >= DETAIL_KEYS_MAX) break;
  }
  return out;
}

export const bodyToExcerpt = (body: string | null): string | null =>
  body === null ? null : body.length <= EXCERPT_MAX ? body : `${body.slice(0, EXCERPT_MAX)}…`;

/** The types one domain holds, straight from the catalog. */
const typesOfDomain = (domain: PostDomainId): string[] =>
  POST_TYPES.filter((t) => t.domain === domain).map((t) => t.id);

@Injectable()
export class FeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attachments: PostAttachmentsService,
    private readonly engagement: EngagementService,
  ) {}

  /**
   * How many published posts there are in total and in each domain, for the
   * counts on the feed's filter pills. Same visibility rule as the feed itself:
   * published and not deleted, whoever wrote them.
   */
  async counts(): Promise<{ total: number; domains: Record<PostDomainId, number> }> {
    const rows = await this.prisma.post.groupBy({
      by: ['postType'],
      where: { status: 'published', deletedAt: null },
      _count: { _all: true },
    });
    const domains: Record<PostDomainId, number> = {
      academic_research: 0,
      ventures_innovation: 0,
      talent_opportunities: 0,
      ecosystem_enablement: 0,
    };
    let total = 0;
    for (const row of rows) {
      total += row._count._all;
      const domain = POST_TYPES.find((t) => t.id === row.postType)?.domain;
      if (domain) domains[domain] += row._count._all;
    }
    return { total, domains };
  }

  async page(viewerUserId: string, options: {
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
    const stats = await this.engagement.statsFor(rows.map((r) => r.id), viewerUserId);
    const covers = await this.attachments.coversFor(rows.map((r) => r.id));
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
        details: publicDetails(row.details),
        stats: stats.get(row.id)!,
        attachmentCount: covers.get(row.id)?.count ?? 0,
        coverId: covers.get(row.id)?.coverId ?? null,
      })),
      total,
    };
  }

  /** One published post, or 404 - also for a draft, whoever owns it. */
  async detail(
    viewerUserId: string,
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
        details: publicDetails(row.details),
        stats: await this.engagement.statsOne(postId, viewerUserId),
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
