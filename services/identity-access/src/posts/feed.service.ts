import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import {
  PostAttachmentsService,
  type AttachmentView,
} from '../post/attachments/post-attachments.service';
import { EngagementService, type PostStats } from './engagement.service';
import { POST_TYPES, type PostDomainId } from './post-types.constants';
import { canViewPublished } from './post-visibility';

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
}

export interface FeedDetail extends Omit<FeedItem, 'excerpt' | 'attachmentCount' | 'coverId'> {
  body: string | null;
  attachments: AttachmentView[];
}

// The visibility rule lives in post-visibility.ts (imported by the post module
// too, without loading this service). Re-exported for existing callers.
export { canViewPublished };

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
          authorId: true,
          title: true,
          body: true,
          details: true,
          publishedAt: true,
          author: { select: { fullName: true, avatarUrl: true, username: true } },
        },
      }),
      this.prisma.post.count({ where }),
    ]);

    const accounts = await this.accountsFor(rows);
    const stats = await this.engagement.statsFor(rows.map((r) => r.id), viewerUserId);
    const attachments = await this.attachments.attachmentsFor(rows.map((r) => r.id));
    // Which of these posts the reader has already applied to, so the Apply
    // button on the card comes back dimmed.
    const applied = await this.engagement.appliedPosts(
      viewerUserId,
      rows.map((r) => r.id),
    );
    return {
      posts: rows.map((row) => {
        const files = attachments.get(row.id) ?? [];
        return {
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
            username: row.author.username,
          },
          details: publicDetails(row.details),
          stats: stats.get(row.id)!,
          // Derived from the same rows the list carries, so the count, the
          // cover and the list can never disagree.
          attachmentCount: files.length,
          coverId: files.find((f) => f.scanStatus === 'clean' && /^image\/(png|jpeg)$/.test(f.contentType))?.id ?? null,
          attachments: files,
          // The reader's own post, computed here where both ids live.
          mine: row.authorId === viewerUserId,
          // The reader's own application, so the card's Apply button knows.
          applied: applied.has(row.id),
        };
      }),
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
        authorId: true,
        status: true,
        deletedAt: true,
        title: true,
        body: true,
        details: true,
        publishedAt: true,
        author: { select: { fullName: true, avatarUrl: true, username: true } },
      },
    });
    if (!row || !canViewPublished('', row)) {
      // The same text for "no such post", "it is a draft" and "it was
      // deleted", so a post id cannot be probed. A reader gets their own
      // drafts through GET /api/posts/:postId, not here.
      throw new NotFoundException('Post not found.');
    }

    const accounts = await this.accountsFor([row]);
    // The reader's own application, for the post page's Apply button (openings only).
    const isOpening = row.postType === 'job_opening' || row.postType === 'internship_opening';
    const applied = isOpening ? (await this.engagement.appliedPosts(viewerUserId, [row.id])).has(row.id) : false;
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
          username: row.author.username,
        },
        details: publicDetails(row.details),
        stats: await this.engagement.statsOne(postId, viewerUserId),
        // The reader's own post, computed here where both ids live.
        mine: row.authorId === viewerUserId,
        applied,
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
    return this.attachments.downloadForFeed(postId, attachmentId, viewerUserId);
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
      map.set(user.id, {
        displayName: user.fullName,
        avatarUrl: user.avatarUrl ?? null,
        username: user.username,
        profile: feedProfileOf(user),
      });
    }    for (const org of orgRows) {
      map.set(org.id, { displayName: org.legalName, avatarUrl: null, username: null });
    }
    for (const inst of instRows) {
      map.set(inst.institutionId, { displayName: inst.name, avatarUrl: null, username: null });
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
