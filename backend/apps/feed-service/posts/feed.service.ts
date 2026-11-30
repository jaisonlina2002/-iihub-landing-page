import { type PostImageView, PostImagesService } from '../../post-service/post/images/post-images.service';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';

import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { RbacService } from '../../identity-service/auth/rbac/rbac.service';
import {
  PostAttachmentsService,
  type AttachmentView,
} from '../../post-service/post/attachments/post-attachments.service';
import { NdaService, type NdaState } from '../../post-service/post/nda/nda.service';
import { NDA_ERRORS } from '../../post-service/post/nda/nda.policy';
import { EngagementService, type PostStats } from './engagement.service';
import { POST_TYPES, type PostDomainId } from './post-types.constants';
import {
  canViewAudience,
  canViewPublished,
  IP_CONSENT_KEY,
  isNdaGated,
  PROTECTED_DETAIL_KEYS,
  PUBLIC_ONLY,
  viewerScope,
  visiblePostWhere,
} from './post-visibility';
import { PERSON_KEYS, publicPeople, SINGLE_PERSON_KEYS } from './team-members';

/**
 * M2-5-PST-09: the feed of published posts. A published post is readable by
 * every signed-in member, whoever wrote it; drafts stay private through the
 * drafts routes. The response carries no contact data and no internal account
 * identifiers - only `mine`, the server's own answer to "did this reader
 * write it", which the web uses to offer Edit to the author alone, and the
 * author's own public profile block (`profile`) for the left drawer, which
 * is as public as the profile's visibility switch says.
 */

/** Most posts one feed page may return. Same cap as every other list route. */
export const FEED_MAX_LIMIT = 50;

/** Posts people can apply to: what a page lists under "Openings". */
export const OPENING_POST_TYPES = ['job_opening', 'internship_opening', 'freelance_gig', 'challenge_competition'] as const;

/** Longest body an item keeps; the full body only comes back per post. */
const EXCERPT_MAX = 280;

/** Caps on the embedded author profile, so one page of feed stays small. */
const PROFILE_BIO_MAX = 500;
const PROFILE_SKILLS_MAX = 12;
const PROFILE_LINKS_MAX = 8;
const PROFILE_ROLES_MAX = 5;
const PROFILE_EDUCATION_MAX = 10;
const PROFILE_EMPLOYMENT_MAX = 10;
const PROFILE_CERTIFICATIONS_MAX = 10;

/**
 * The author's public profile, embedded so the card's left drawer can open
 * straight into a full profile (bio, role, affiliation, links) with no second
 * request. It is only ever as public as the profile's own visibility switch:
 * a `public` profile comes back as an object (empty fields stay null/empty),
 * any other visibility as `null`, and an organisation or institution - not a
 * user profile at all - never carries the key. No contact data (email, phone)
 * is ever part of it, whatever the account's hideContactInfo says.
 */
export interface FeedAuthorProfile {
  id: string;
  username: string | null;
  bio: string | null;
  location: string | null;
  skills: string[];
  portfolioUrl: string | null;
  /** Step-3 profile links, e.g. { linkedin: "https://..." }. */
  socialLinks: Record<string, string>;
  /** The personas the person picked in profile setup ("role" on the drawer). */
  roles: string[];
  institution: string | null;
  verified: boolean;
  /** The person's degree rows, as saved in profile setup (schools they attended). */
  education: {
    institutionName: string;
    qualificationLevel: string;
    degreeField: string | null;
    startYear: number | null;
    endYear: number | null;
    grade: string | null;
  }[];
  /** Where they work, step 2 of profile setup. */
  experience: {
    organisationName: string;
    title: string;
    startYear: number | null;
    endYear: number | null;
  }[];
  /** Step-3 certifications, trimmed for the feed. */
  certifications: {
    name: string;
    issuer: string | null;
    year: number | null;
  }[];
}

export interface FeedAuthor {
  /** The person's name, or the organisation's / institution's display name. */
  displayName: string;
  /** Profile picture of a person; null for an organisation or institution. */
  avatarUrl: string | null;
  /**
   * The person's handle, so a name in the feed can open their profile.
   * Null for an organisation or an institution, which have no profile page.
   */
  username: string | null;
  /** The organisation's / institution's logo; always null for a person. */
  logoUrl: string | null;
  /**
   * True when the platform has verified the organisation or institution
   * (organizations.verified / institutions.verified - the work-email domain
   * approval, M2-5-02). A person has no entity verification, so their posts
   * always carry false and the web never shows a badge for them.
   */
  verified: boolean;
  /**
   * Present on individual accounts: the public profile object, `null` when
   * the person's profile is not public, absent for organisations/institutions.
   */
  profile?: FeedAuthorProfile | null;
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
  /** 'public', or 'institution' (only the institution's members and associated people read it). */
  audience: string;
  /** How many files the post has attached. */
  attachmentCount: number;
  /** The attachment to show as the card's picture (a clean PNG or JPG), or null. */
  coverId: string | null;
  /**
   * The attachments themselves, metadata and scan status only - no storage
   * key. The card draws pictures from the clean images and file cards from
   * the documents; `attachmentCount` and `coverId` are derived from these
   * same rows so the three always agree. Absent attachments read as `[]`.
   */
  attachments: AttachmentView[];
  /** The post's pictures in order (signed display links); [] when locked. */
  images: PostImageView[];
  /**
   * True when the reader wrote this post (the server's own
   * `currentUserId === post.authorId`, decided where both ids exist). The
   * response never carries either id, so this flag is the only ownership
   * signal the feed gives - and only the author ever sees Edit on the card.
   */
  mine: boolean;
  /**
   * True when the reader has already applied to this job or internship
   * opening, so the Apply button starts dimmed. False on every other post.
   */
  applied: boolean;
  /**
   * True when the post's IP status puts its body and files behind an NDA
   * (objective #5). The card still shows title, author and details; `excerpt`
   * and `attachments` are withheld until `ndaState` says the viewer may read
   * them (`approved` or `owner`).
   */
  gated: boolean;
  /** The viewer's NDA state for this post; `none` on an ungated post. */
  ndaState: NdaState;
}

export interface FeedDetail extends Omit<FeedItem, 'excerpt' | 'attachmentCount' | 'coverId'> {
  body: string | null;
  attachments: AttachmentView[];
  /** The post's pictures in order (signed display links); [] when locked. */
  images: PostImageView[];
}

// The visibility rule lives in post-visibility.ts (imported by the post module
// too, without loading this service). Re-exported for existing callers.
export { canViewPublished };

/** Longest value one detail keeps, and most keys one post may carry through. */
const DETAIL_VALUE_MAX = 300;
const DETAIL_KEYS_MAX = 30;

/** The rows both feed pages read, as one selection (see toItems). */
const FEED_ROW_SELECT = {
  id: true,
  postType: true,
  accountType: true,
  accountId: true,
  authorId: true,
  title: true,
  body: true,
  details: true,
  publishedAt: true,
  audience: true,
  author: { select: { fullName: true, avatarUrl: true, username: true } },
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
    // The owner's publication consent is a record for the platform, not a card fact.
    if (key === 'tags' || key === 'fields' || key === IP_CONSENT_KEY || typeof value !== 'string') continue;
    const text = value.trim();
    if (!text) continue;
    // Person lists are JSON: never cut mid-way, and never expose emails or account ids.
    const personField = (PERSON_KEYS as readonly string[]).includes(key);
    const maxPeople = (SINGLE_PERSON_KEYS as readonly string[]).includes(key) ? 1 : undefined;
    out[key] = personField && text.startsWith('[')
      ? publicPeople(text, maxPeople)
      : text.slice(0, DETAIL_VALUE_MAX);
    if (Object.keys(out).length >= DETAIL_KEYS_MAX) break;
  }
  return out;
}

/**
 * The same details with the keys that link straight to the protected files
 * removed: a locked viewer gets the card facts (institution, domain, stage)
 * but never a repository, drive, PDF or demo URL.
 */
export function lockedDetails(details: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(details)) {
    if ((PROTECTED_DETAIL_KEYS as readonly string[]).includes(key)) continue;
    out[key] = value;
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
  PAGE_NOT_FOUND: 'That organisation or institution page was not found.',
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
    private readonly nda: NdaService,
    // Optional only so older unit tests can build the service without it.
    @Optional() private readonly postImages?: PostImagesService,
  ) {}

  /**
   * How many published posts there are in total and in each domain, for the
   * counts on the feed's filter pills. Same visibility rule as the feed itself:
   * published and not deleted, whoever wrote them.
   */
  async counts(viewerUserId?: string): Promise<{ total: number; domains: Record<PostDomainId, number> }> {
    const scope = await viewerScope(this.prisma, viewerUserId);
    const rows = await this.prisma.post.groupBy({
      by: ['postType'],
      where: { status: 'published', deletedAt: null, AND: [visiblePostWhere(scope)] },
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

    const scope = await viewerScope(this.prisma, viewerUserId);
    const where = {
      status: 'published' as const,
      deletedAt: null,
      AND: [visiblePostWhere(scope)],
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
    return this.accountPage(viewerUserId, await this.mineAccount(viewerUserId), options);
  }

  /**
   * An organisation's or institution's page posts (GET /api/feed/page/:kind/:slug),
   * for any signed-in reader - the same visibility as the feed (published, not
   * deleted). `openings` keeps only posts people can apply to. Only approved,
   * not-deleted pages answer; anything else is a 404. Same keyset paging and
   * index as account=mine (posts_account_published_idx).
   */
  async pagePosts(
    viewerUserId: string,
    kind: 'organization' | 'institution',
    slug: string,
    options: { limit?: number; cursor?: string; openings?: boolean },
  ): Promise<{ posts: FeedItem[]; nextCursor: string | null }> {
    const accountId =
      kind === 'organization'
        ? (
            await this.prisma.organization.findFirst({
              where: { slug, status: 'approved', deletedAt: null },
              select: { id: true },
            })
          )?.id
        : (
            await this.prisma.institution.findFirst({
              where: { slug, status: 'approved', deletedAt: null },
              select: { institutionId: true },
            })
          )?.institutionId;
    if (!accountId) throw new NotFoundException(FEED_ERRORS.PAGE_NOT_FOUND);
    return this.accountPage(
      viewerUserId,
      { accountType: kind, accountId },
      { limit: options.limit, cursor: options.cursor, types: options.openings ? OPENING_POST_TYPES : undefined },
    );
  }

  /** One account's published posts, newest first, keyset-paged (shared by account=mine and page posts). */
  private async accountPage(
    viewerUserId: string,
    account: { accountType: 'individual' | 'organization' | 'institution'; accountId: string },
    options: { limit?: number; domain?: string; type?: string; types?: readonly string[]; cursor?: string },
  ): Promise<{ posts: FeedItem[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(options.limit ?? 20, 1), FEED_MAX_LIMIT);
    const after = options.cursor === undefined ? null : decodeCursor(options.cursor);
    const scope = await viewerScope(this.prisma, viewerUserId);

    const where = {
      accountType: account.accountType,
      accountId: account.accountId,
      status: 'published' as const,
      deletedAt: null,
      AND: [visiblePostWhere(scope)],
      ...(options.types
        ? { postType: { in: [...options.types] } }
        : options.type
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
      authorId: string;
      title: string | null;
      body: string | null;
      details: unknown;
      publishedAt: Date | null;
      audience: string;
      author: { fullName: string; avatarUrl: string | null; username: string | null };
    }[],
    viewerUserId: string,
  ): Promise<FeedItem[]> {
    const accounts = await this.accountsFor(rows);
    const stats = await this.engagement.statsFor(rows.map((r) => r.id), viewerUserId);
    const attachments = await this.attachments.attachmentsFor(
      rows.map((r) => r.id),
      rows.filter((r) => r.authorId === viewerUserId).map((r) => r.id),
    );
    const images = this.postImages ? await this.postImages.imagesFor(rows.map((r) => r.id)) : new Map<string, PostImageView[]>();
    // Which of these posts the reader has already applied to, so the one-click
    // Apply on an opening comes back dimmed.
    const applied = await this.engagement.appliedPosts(
      viewerUserId,
      rows.map((r) => r.id),
    );
    // The NDA state of every IP-gated post on this page (one agreement query;
    // empty map when nothing is gated). A locked card keeps its title, author
    // and details but carries no excerpt and no files.
    const ndaStates = await this.nda.statesFor(viewerUserId, rows);
    return rows.map((row) => {
      const files = attachments.get(row.id) ?? [];
      const gated = ndaStates.has(row.id);
      const ndaState = ndaStates.get(row.id) ?? 'none';
      const locked = gated && ndaState !== 'approved' && ndaState !== 'owner';
      const details = publicDetails(row.details);
      return {
        id: row.id,
        postType: row.postType,
        accountType: row.accountType,
        audience: row.audience,
        title: row.title,
        excerpt: locked ? null : bodyToExcerpt(row.body),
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
          username: row.author.username,
          // The account row itself is gone (or unreadable): the post keeps its
          // author's name from the posts row and claims no logo and no
          // verification it cannot check.
          logoUrl: null,
          verified: false,
        },
        details: locked ? lockedDetails(details) : details,
        stats: stats.get(row.id)!,
        // Derived from the same rows the list carries, so the count, the
        // cover and the list can never disagree - and a locked card lists no
        // files at all.
        attachmentCount: locked ? 0 : files.length,
        coverId:
          locked
            ? null
            : (files.find((f) => f.scanStatus === 'clean' && /^image\/(png|jpeg)$/.test(f.contentType))?.id ?? null),
        attachments: locked ? [] : files,
        // The post's pictures, in order; withheld from a locked card like files.
        images: locked ? [] : (images.get(row.id) ?? []),
        // The reader's own post, computed here where both ids live.
        mine: row.authorId === viewerUserId,
        // The reader's own application, so the card's Apply button knows.
        applied: applied.has(row.id),
        gated,
        ndaState,
      };
    });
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
        authorId: true,
        status: true,
        deletedAt: true,
        title: true,
        body: true,
        details: true,
        publishedAt: true,
        audience: true,
        author: { select: { fullName: true, avatarUrl: true, username: true } },
      },
    });
    if (!row || !canViewPublished(await viewerScope(this.prisma, viewerUserId), row)) {
      // The same text for "no such post", "it is a draft" and "it was
      // deleted", so a post id cannot be probed. A reader gets their own
      // drafts through GET /api/posts/:postId, not here.
      throw new NotFoundException('Post not found.');
    }

    const accounts = await this.accountsFor([row]);
    // The reader's own application, for the post page's Apply button (openings only).
    const isOpening = row.postType === 'job_opening' || row.postType === 'internship_opening';
    const applied = isOpening ? (await this.engagement.appliedPosts(viewerUserId, [row.id])).has(row.id) : false;
    // NDA gate (objective #5): an IP-protected post serves its card to
    // everyone and its body, link details and files only to a viewer with an
    // approved agreement (or who manages the post).
    const gated = isNdaGated(row.postType, row.details);
    const ndaState: NdaState = gated ? await this.nda.state(viewerUserId, row) : 'none';
    const locked = gated && ndaState !== 'approved' && ndaState !== 'owner';
    const details = publicDetails(row.details);
    return {
      post: {
        id: row.id,
        postType: row.postType,
        accountType: row.accountType,
        audience: row.audience,
        title: row.title,
        body: locked ? null : row.body,
        tags: (row.details as { tags?: string[] | string } | null)?.tags ?? null,
        // Same CHECK: a published row has a publish time.
        publishedAt: row.publishedAt as Date,
        author: accounts.get(row.accountId) ?? {
          displayName: row.author.fullName,
          avatarUrl: row.author.avatarUrl ?? null,
          username: row.author.username,
          logoUrl: null,
          verified: false,
        },
        details: locked ? lockedDetails(details) : details,
        stats: await this.engagement.statsOne(postId, viewerUserId),
        // The reader's own post, computed here where both ids live.
        mine: row.authorId === viewerUserId,
        applied,
        // Metadata only, with the scan status; the file itself comes from
        // downloadForFeed, clean files only. A locked post lists none.
        attachments: locked ? [] : await this.attachments.listForFeed(postId, row.authorId === viewerUserId),
        images: locked ? [] : ((await this.postImages?.imagesFor([postId]))?.get(postId) ?? []),
        gated,
        ndaState,
      },
    };
  }

  /**
   * A published post's attachment, for a signed-in reader. The post must be a
   * published one (the same 404 otherwise) and the file must have scanned
   * clean; the correctness of "clean" lives in the attachments service.
   *
   * A gated post's files are also behind the NDA: without an approved
   * agreement this is a 403, whatever the file's own access says.
   */
  async downloadAttachment(
    viewerUserId: string,
    postId: string,
    attachmentId: string,
  ) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: { id: true, postType: true, accountType: true, accountId: true, status: true, deletedAt: true, details: true, audience: true },
    });
    if (!post || !canViewPublished(await viewerScope(this.prisma, viewerUserId), post)) {
      throw new NotFoundException('Post not found.');
    }
    if (!(await this.nda.unlocks(viewerUserId, post))) {
      throw new ForbiddenException(NDA_ERRORS.NDA_REQUIRED);
    }
    return this.attachments.downloadForFeed(postId, attachmentId, viewerUserId);
  }

  /**
   * The small inline version of that same file. It goes through the exact
   * published-post and NDA checks above, then the attachment service applies
   * its own scan/access checks and resizes. Only clean images are requested;
   * the original remains the download and full-size viewer's job.
   */
  /** Whether a post is NDA-gated (post-level). Used for cache-control decisions. */
  async isPostNdaGated(postId: string): Promise<boolean> {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: { postType: true, details: true },
    });
    if (!post) return false;
    return isNdaGated(post.postType, post.details);
  }

  /** Public preview image for a post (no NDA/auth required). Returns null if none designated. */
  async publicPreviewImage(postId: string, width: number): Promise<{ content: Buffer; contentType: 'image/webp'; sizeBytes: number } | null> {
    if (![480, 960].includes(width)) return null;
    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null },
      select: { id: true, details: true, audience: true, accountType: true, accountId: true },
    });
    // The route is public and the viewer unknown: only posts everyone may see
    // (an institution-only post's preview stays inside the institution).
    if (!post || !canViewAudience(PUBLIC_ONLY, post)) return null;
    const details = (post.details && typeof post.details === 'object' && !Array.isArray(post.details)) ? (post.details as Record<string, unknown>) : {};
    const previewId = typeof details['publicPreviewAttachmentId'] === 'string' ? details['publicPreviewAttachmentId'] : '';
    if (!/^[0-9a-f-]{36}$/i.test(previewId)) return null;

    // Reuse the existing display pipeline (scan/access checks + WebP resize).
    try {
      const file = await this.attachments.displayForFeed(postId, previewId, '', width as 480 | 960);
      return { content: file.content, contentType: file.contentType, sizeBytes: file.sizeBytes };
    } catch {
      return null;
    }
  }

  async displayAttachmentImage(
    viewerUserId: string,
    postId: string,
    attachmentId: string,
    width: number,
  ) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: {
        id: true, postType: true, accountType: true, accountId: true,
        status: true, deletedAt: true, details: true, audience: true,
      },
    });
    if (!post || !canViewPublished(await viewerScope(this.prisma, viewerUserId), post)) {
      throw new NotFoundException('Post not found.');
    }
    if (!(await this.nda.unlocks(viewerUserId, post))) {
      throw new ForbiddenException(NDA_ERRORS.NDA_REQUIRED);
    }
    return this.attachments.displayForFeed(postId, attachmentId, viewerUserId, width);
  }

  /**
   * Display names for the posting accounts. An organisation or institution's
   * post answers with the body's name, never the person who pressed publish;
   * the author (person) is kept only as the fallback picture/name for an
   * individual account.
   */
  private async accountsFor(
    posts: { accountType: string; accountId: string; author: { fullName: string; avatarUrl: string | null; username: string | null } }[],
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
            select: {
              id: true,
              fullName: true,
              avatarUrl: true,
              username: true,
              bio: true,
              location: true,
              skills: true,
              portfolioUrl: true,
              socialLinks: true,
              accountRole: true,
              visibility: true,
              verificationBadge: true,
              institution: { select: { name: true } },
              educations: {
                orderBy: { startYear: 'asc' as const },
                select: {
                  institutionName: true,
                  qualificationLevel: true,
                  degreeField: true,
                  startYear: true,
                  endYear: true,
                  grade: true,
                },
              },
              employment: {
                orderBy: { startYear: 'asc' as const },
                select: {
                  organisationName: true,
                  title: true,
                  startYear: true,
                  endYear: true,
                },
              },
              certifications: true,
            },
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
      // the honest `verified: false` travel, plus the public profile block
      // for the card's left drawer.
      map.set(user.id, {
        displayName: user.fullName,
        avatarUrl: user.avatarUrl ?? null,
        username: user.username,
        logoUrl: null,
        verified: false,
        profile: feedProfileOf(user),
      });
    }
    for (const org of orgRows) {
      map.set(org.id, {
        displayName: org.legalName,
        avatarUrl: null,
        username: null,
        logoUrl: org.logoUrl ?? null,
        verified: org.verified,
      });
    }
    for (const inst of instRows) {
      map.set(inst.institutionId, {
        displayName: inst.name,
        avatarUrl: null,
        username: null,
        logoUrl: inst.logoUrl ?? null,
        verified: inst.verified,
      });
    }
    return map;
  }
}

/**
 * The public half of one person's profile, or `null` when the visibility
 * switch is anything but `public` (private/custom stay private in the feed
 * too; the audience rules of `custom` are not re-evaluated per reader here,
 * which errs on showing less, never more).
 */
function feedProfileOf(user: {
  id: string;
  username: string;
  bio: string | null;
  location: string | null;
  skills: string[];
  portfolioUrl: string | null;
  socialLinks: unknown;
  accountRole: string[];
  visibility: string;
  verificationBadge: boolean;
  institution: { name: string } | null;
  educations: {
    institutionName: string;
    qualificationLevel: string;
    degreeField: string | null;
    startYear: number | null;
    endYear: number | null;
    grade: string | null;
  }[];
  employment: {
    organisationName: string;
    title: string;
    startYear: number | null;
    endYear: number | null;
  }[];
  certifications: unknown;
}): FeedAuthorProfile | null {
  if (user.visibility !== 'public') return null;
  const links: Record<string, string> = {};
  if (user.socialLinks && typeof user.socialLinks === 'object' && !Array.isArray(user.socialLinks)) {
    for (const [key, value] of Object.entries(user.socialLinks as Record<string, unknown>)) {
      // Only https URLs make it out, whatever was stored.
      if (typeof value !== 'string' || !value.startsWith('https://')) continue;
      links[key] = value;
      if (Object.keys(links).length >= PROFILE_LINKS_MAX) break;
    }
  }
  // Certifications are stored as free-form JSON (set by profile setup);
  // keep only the few fields that are safe to render publicly.
  const certifications: FeedAuthorProfile['certifications'] = Array.isArray(user.certifications)
    ? (user.certifications as unknown[])
        .slice(0, PROFILE_CERTIFICATIONS_MAX)
        .flatMap((entry) => {
          if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [];
          const c = entry as Record<string, unknown>;
          if (typeof c.name !== 'string' || c.name.trim() === '') return [];
          const year = typeof c.year === 'number'
            ? c.year
            : typeof c.year === 'string' && /^\d{4}$/.test(c.year)
              ? Number(c.year)
              : null;
          return [{
            name: c.name.slice(0, 120),
            issuer: typeof c.issuer === 'string' ? c.issuer.slice(0, 120) : null,
            year,
          }];
        })
    : [];

  return {
    id: user.id,
    username: user.username || null,
    bio: user.bio ? user.bio.slice(0, PROFILE_BIO_MAX) : null,
    location: user.location || null,
    skills: user.skills.slice(0, PROFILE_SKILLS_MAX),
    portfolioUrl: user.portfolioUrl || null,
    socialLinks: links,
    roles: user.accountRole.slice(0, PROFILE_ROLES_MAX),
    institution: user.institution?.name ?? null,
    verified: user.verificationBadge,
    education: user.educations.slice(0, PROFILE_EDUCATION_MAX).map((e) => ({
      institutionName: e.institutionName,
      qualificationLevel: e.qualificationLevel,
      degreeField: e.degreeField,
      startYear: e.startYear,
      endYear: e.endYear,
      grade: e.grade,
    })),
    experience: user.employment.slice(0, PROFILE_EMPLOYMENT_MAX).map((e) => ({
      organisationName: e.organisationName,
      title: e.title,
      startYear: e.startYear,
      endYear: e.endYear,
    })),
    certifications,
  };
}
