import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { RbacService } from '../auth/rbac/rbac.service';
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
  /** The organisation's / institution's logo; always null for a person. */
  logoUrl: string | null;
  /**
   * True when the platform has verified the organisation or institution
   * (organizations.verified / institutions.verified - the work-email domain
   * approval, M2-5-02). A person has no entity verification, so their posts
   * always carry false and the web never shows a badge for them.
   */
  verified: boolean;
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

/** The rows both feed pages read, as one selection (see toItems). */
const FEED_ROW_SELECT = {
  id: true,
  postType: true,
  accountType: true,
  accountId: true,
  title: true,
  body: true,
  details: true,
  publishedAt: true,
  author: { select: { fullName: true, avatarUrl: true } },
} as const;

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

/** Types the one domain holds, straight from the catalog. */
const typesOfDomain = (domain: PostDomainId): string[] =>
  POST_TYPES.filter((t) => t.domain === domain).map((t) => t.id);

/** Refusals unique to reading the feed page (M2-5-PST-09, account=mine). */
export const FEED_ERRORS = {
  /** No user row, or an organisation/institution user with no active membership. */
  NO_ACCOUNT: 'This account cannot read its own posts.',
  /** The cursor is not one this endpoint handed out. */
  CURSOR: 'That page cursor is not valid.',
  /** A cursor outside account=mine would be silently ignored - refuse it. */
  CURSOR_SCOPE: 'cursor only belongs to account=mine.',
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The `account=mine` page cursor is opaque to clients: base64url of
 * "<epoch ms>|<post id>", naming the last row of the page just served. The
 * next page asks for rows strictly after it in (published_at desc, id desc),
 * which is exactly the walk of posts_account_published_idx - no OFFSET, no
 * count(*).
 */
export function encodeCursor(row: { publishedAt: Date; id: string }): string {
  return Buffer.from(`${row.publishedAt.getTime()}|${row.id}`, 'utf8').toString('base64url');
}

/** Parses a cursor, or refuses it: garbage is a 400, never a silent first page. */
export function decodeCursor(raw: string): { publishedAt: Date; id: string } {
  const text = Buffer.from(raw, 'base64url').toString('utf8');
  const at = text.indexOf('|');
  const ms = at > 0 ? text.slice(0, at) : '';
  const id = at > 0 ? text.slice(at + 1) : '';
  // Buffer.from never throws on junk (it skips invalid characters), so the
  // decoded shape is the validation: digits within Date range, then a uuid.
  if (!/^\d{1,15}$/.test(ms) || !UUID_RE.test(id)) {
    throw new BadRequestException(FEED_ERRORS.CURSOR);
  }
  return { publishedAt: new Date(Number(ms)), id };
}

@Injectable()
export class FeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attachments: PostAttachmentsService,
    private readonly engagement: EngagementService,
    private readonly rbac: RbacService,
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

  async page(
    viewerUserId: string,
    options: {
      limit?: number;
      offset?: number;
      domain?: string;
      type?: string;
      account?: string;
      cursor?: string;
    },
  ): Promise<
    { posts: FeedItem[]; total: number } | { posts: FeedItem[]; nextCursor: string | null }
  > {
    if (options.cursor !== undefined && options.account !== 'mine') {
      throw new BadRequestException(FEED_ERRORS.CURSOR_SCOPE);
    }
    if (options.account === 'mine') return this.minePage(viewerUserId, options);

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
        select: FEED_ROW_SELECT,
      }),
      this.prisma.post.count({ where }),
    ]);

    return { posts: await this.toItems(rows, viewerUserId), total };
  }

  /**
   * One account's own feed (`GET /api/feed?account=mine`): a person's own
   * published posts, or their organisation's / institution's. Newest first,
   * walked with a keyset cursor rather than OFFSET, and answered WITHOUT a
   * count(*) - "is there more?" is the one row beyond the page (limit + 1),
   * so the request stays two bounded index scans however large the account
   * grows. Drafts and deleted posts stay out through the same visibility
   * words every feed read shares.
   */
  private async minePage(
    viewerUserId: string,
    options: { limit?: number; domain?: string; type?: string; cursor?: string },
  ): Promise<{ posts: FeedItem[]; nextCursor: string | null }> {
    const account = await this.mineAccount(viewerUserId);
    const limit = Math.min(Math.max(options.limit ?? 20, 1), FEED_MAX_LIMIT);
    const after = options.cursor === undefined ? null : decodeCursor(options.cursor);

    const where = {
      accountType: account.accountType,
      accountId: account.accountId,
      status: 'published' as const,
      deletedAt: null,
      ...(options.type
        ? { postType: options.type }
        : options.domain
          ? { postType: { in: typesOfDomain(options.domain as PostDomainId) } }
          : {}),
      // Strictly after the cursor row in (published_at DESC, id DESC): the
      // row-wise "older than" expansion Prisma can express.
      ...(after
        ? {
            OR: [
              { publishedAt: { lt: after.publishedAt } },
              { publishedAt: after.publishedAt, id: { lt: after.id } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.post.findMany({
      where,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: FEED_ROW_SELECT,
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const posts = await this.toItems(pageRows, viewerUserId);
    const last = pageRows[pageRows.length - 1];
    // Same database CHECK as every feed read: a published row carries
    // published_at, so the cursor names a real instant.
    return { posts, nextCursor: hasMore && last ? encodeCursor({ publishedAt: last.publishedAt as Date, id: last.id }) : null };
  }

  /**
   * The account this session reads as, from the session user alone - never
   * from a query parameter. A person reads their own posts; an organisation
   * or institution reads its own through an ACTIVE membership. Deliberately
   * not the admin check the posting path uses: reading the account's feed is
   * membership, not administration, and Members (the Owner/Admin/Member
   * roles) must still see their organisation's posts. No row at all - a
   * deleted user, or an org account whose membership was removed - is a 403,
   * never a silent empty page that would read as "you have no posts".
   */
  private async mineAccount(
    userId: string,
  ): Promise<{ accountType: 'individual' | 'organization' | 'institution'; accountId: string }> {
    const account = await this.rbac.loadAccount(userId);
    if (!account) throw new ForbiddenException(FEED_ERRORS.NO_ACCOUNT);

    if (account.accountType === 'individual') {
      return { accountType: 'individual', accountId: userId };
    }
    if (account.accountState !== 'active') throw new ForbiddenException(FEED_ERRORS.NO_ACCOUNT);

    if (account.accountType === 'organization') {
      const membership = await this.rbac.findActiveOrgMembership(userId);
      if (membership) return { accountType: 'organization', accountId: membership.orgId };
    }
    if (account.accountType === 'institution') {
      const membership = await this.rbac.findActiveInstitutionMembership(userId);
      if (membership) return { accountType: 'institution', accountId: membership.institutionId };
    }
    throw new ForbiddenException(FEED_ERRORS.NO_ACCOUNT);
  }

  /** The columns both feed pages read: one shape, so the mapping cannot drift. */
  private async toItems(
    rows: {
      id: string;
      postType: string;
      accountType: string;
      accountId: string;
      title: string | null;
      body: string | null;
      details: unknown;
      publishedAt: Date | null;
      author: { fullName: string; avatarUrl: string | null };
    }[],
    viewerUserId: string,
  ): Promise<FeedItem[]> {
    const accounts = await this.accountsFor(rows);
    const stats = await this.engagement.statsFor(rows.map((r) => r.id), viewerUserId);
    const covers = await this.attachments.coversFor(rows.map((r) => r.id));
    return rows.map((row) => ({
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
        // The account row itself is gone (or unreadable): the post keeps its
        // author's name from the posts row and claims no logo and no
        // verification it cannot check.
        logoUrl: null,
        verified: false,
      },
      details: publicDetails(row.details),
      stats: stats.get(row.id)!,
      attachmentCount: covers.get(row.id)?.count ?? 0,
      coverId: covers.get(row.id)?.coverId ?? null,
    }));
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
          logoUrl: null,
          verified: false,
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
            select: { id: true, legalName: true, logoUrl: true, verified: true },
          })
        : Promise.resolve([]),
      institutions.size
        ? this.prisma.institution.findMany({
            where: { institutionId: { in: [...institutions] } },
            select: { institutionId: true, name: true, logoUrl: true, verified: true },
          })
        : Promise.resolve([]),
    ]);

    const map = new Map<string, FeedAuthor>();
    for (const user of users) {
      // A person has no entity verification and no logo: their avatar and
      // the honest `verified: false` travel, nothing else.
      map.set(user.id, {
        displayName: user.fullName,
        avatarUrl: user.avatarUrl ?? null,
        logoUrl: null,
        verified: false,
      });
    }
    for (const org of orgRows) {
      map.set(org.id, {
        displayName: org.legalName,
        avatarUrl: null,
        logoUrl: org.logoUrl ?? null,
        verified: org.verified,
      });
    }
    for (const inst of instRows) {
      map.set(inst.institutionId, {
        displayName: inst.name,
        avatarUrl: null,
        logoUrl: inst.logoUrl ?? null,
        verified: inst.verified,
      });
    }
    return map;
  }
}
