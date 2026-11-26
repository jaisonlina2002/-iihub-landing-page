import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { ORG_PROFILE_MESSAGES } from './organisation.constants';

export type OrgAccountType = 'organization' | 'institution';

/** How many posts, credit entries and activity items the dashboard lists. */
export const DASHBOARD_RECENT_POSTS = 10;
export const DASHBOARD_RECENT_CREDITS = 5;
export const DASHBOARD_RECENT_ACTIVITY = 10;
/** Days in the engagement trend, ending today (IST). */
export const DASHBOARD_TREND_DAYS = 30;
/** Top posts are ranked among this many newest published posts. */
export const DASHBOARD_TOP_POOL = 50;
export const DASHBOARD_TOP_POSTS = 5;
/** Most posts one insights request may ask about (one feed page is 20). */
export const POST_INSIGHTS_MAX = 50;
/** Cap on the verification history (a handful of rows in practice). */
export const VERIFICATION_HISTORY_MAX = 50;

export interface DashboardPost {
  id: string;
  title: string | null;
  postType: string;
  status: string;
  updatedAt: Date;
  publishedAt: Date | null;
  likes: number;
  comments: number;
  reshares: number;
}

export interface DashboardCreditEntry {
  amount: number;
  reason: string;
  postId: string | null;
  createdAt: Date;
}

/**
 * What happened to the organisation, newest first. Built from audit_log rows
 * about this organisation and from its published posts - nothing is recorded
 * twice and nothing is invented.
 */
export type DashboardActivityKind =
  | 'registered'
  | 'domain_verified'
  | 'approved'
  | 'reinstated'
  | 'rejected'
  | 'suspended'
  | 'post_published';

export interface DashboardActivity {
  kind: DashboardActivityKind;
  at: Date;
  /** The platform team's reason, for rejected and suspended. */
  reason?: string | null;
  /** For post_published. */
  postId?: string;
  title?: string | null;
}

/** New activity on one day (IST). Zero-filled, oldest first. */
export interface DashboardTrendDay {
  day: string; // YYYY-MM-DD
  likes: number;
  comments: number;
  reshares: number;
  follows: number;
  posts: number;
  applications: number;
}

/** New activity in a 7-day window. */
export interface DashboardWeek {
  likes: number;
  comments: number;
  reshares: number;
  follows: number;
  posts: number;
  applications: number;
}

export interface DashboardTopPost {
  id: string;
  title: string | null;
  postType: string;
  publishedAt: Date | null;
  likes: number;
  comments: number;
  reshares: number;
  /** likes + 2 x comments + 3 x reshares: a comment or reshare is worth more than a tap. */
  score: number;
}

export interface OrgDashboardView {
  kind: OrgAccountType;
  /** The organisation's or institution's id - the account the posts belong to. */
  accountId: string;
  /** The signed-in admin, for the header. */
  viewer: { name: string; designation: string | null; role: 'admin' };
  /** Active memberships. One admin per organisation today (product decision). */
  members: { active: number };
  posts: { published: number; drafts: number };
  /** Totals over the account's posts that are not deleted. */
  engagement: { likes: number; comments: number; reshares: number };
  /** People following the page. Null for institutions: they cannot be followed yet. */
  followers: number | null;
  /** Active applications to the account's posts, and how many still wait for a decision. */
  applications: { total: number; pending: number };
  /**
   * People who list this page on their profile (org_affiliations), now and in
   * the past. A head count from the trigger-kept counters, never count(*). It
   * counts every link, including private profiles the admin cannot list: only
   * the number is shown, never who.
   */
  people: { current: number; past: number };
  /**
   * Institutions only (null for organisations): confirmed associations and
   * those waiting for an answer, from the trigger-kept counters.
   */
  associations: { active: number; pending: number } | null;
  /** New activity per day for the last DASHBOARD_TREND_DAYS days. */
  trend: DashboardTrendDay[];
  /** The last 7 days against the 7 before them, from the trend. */
  week: { current: DashboardWeek; previous: DashboardWeek };
  /** Best-performing recent published posts. */
  topPosts: DashboardTopPost[];
  credits: { balance: number; recent: DashboardCreditEntry[] };
  /** Newest change first, drafts and published together. */
  recentPosts: DashboardPost[];
  activity: DashboardActivity[];
}

/** One verification event: the same kinds as the activity feed, minus posts. */
export type VerificationEvent = Omit<DashboardActivity, 'postId' | 'title'> & {
  kind: Exclude<DashboardActivityKind, 'post_published'>;
};

/**
 * Where the organisation stands with I2HUB. Verification is by work-email
 * domain only (M2-5-02): the emailed code proves the domain, and the platform
 * team can approve, reject, suspend or reinstate. There are no documents to
 * submit in the approved workflow.
 */
export interface OrgVerificationView {
  kind: OrgAccountType;
  status: string;
  verified: boolean;
  domain: string | null;
  /** The platform team's reason for a rejection or suspension. */
  statusReason: string | null;
  method: 'work_email_domain';
  registeredAt: Date;
  /** When the emailed code proved the domain; null if it never has. */
  domainVerifiedAt: Date | null;
  /** Newest first. */
  history: VerificationEvent[];
}

/**
 * audit_log actions an organisation may see about itself, and how they read.
 * Anything else - for example 'org_duplicate_name_flag', an internal note for
 * the platform team - is never shown.
 */
const VISIBLE_AUDIT_ACTIONS = ['org_register', 'org_domain_verified', 'approve', 'reject', 'suspend'];

interface Membership {
  accountId: string;
  designation: string | null;
}

/**
 * The organisation dashboard's figures. Every number is counted from the
 * database for ONE account - the organisation or institution the caller is
 * the active admin of, found from the session - so nothing is estimated and no
 * account can see another's figures. Features with no data yet (applicants,
 * followers, page views, TC_COL_002's student and mentor counts) are not
 * reported at all rather than reported as zero.
 */
@Injectable()
export class OrgDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(userId: string, accountType: OrgAccountType): Promise<OrgDashboardView> {
    const { accountId, designation } = await this.membership(userId, accountType);
    const ownPosts = { accountType, accountId, deletedAt: null };

    const today = istToday();
    const since = addDays(today, -(DASHBOARD_TREND_DAYS - 1));

    // Every figure is a primary-key or bounded index read: the counters are
    // kept by DB triggers (account_stats migration), so a live refresh never
    // runs count(*) over likes, comments or reshares.
    const [
      user,
      members,
      stats,
      dailyRows,
      balance,
      recentCredits,
      recentPosts,
      auditRows,
      publishedPosts,
      topPool,
    ] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } }),
      accountType === 'organization'
        ? this.prisma.orgMember.count({ where: { orgId: accountId, status: 'active' } })
        : this.prisma.institutionMember.count({ where: { institutionId: accountId, status: 'active' } }),
      this.prisma.accountStats.findUnique({
        where: { accountType_accountId: { accountType, accountId } },
      }),
      this.prisma.accountDailyStats.findMany({
        where: { accountType, accountId, day: { gte: since } },
        orderBy: { day: 'asc' },
        take: DASHBOARD_TREND_DAYS,
      }),
      this.balanceOf(accountType, accountId),
      this.prisma.creditLedger.findMany({
        where: { accountType, accountId },
        orderBy: { createdAt: 'desc' },
        take: DASHBOARD_RECENT_CREDITS,
        select: { amount: true, reason: true, postId: true, createdAt: true },
      }),
      this.prisma.post.findMany({
        where: ownPosts,
        orderBy: { updatedAt: 'desc' },
        take: DASHBOARD_RECENT_POSTS,
        select: {
          id: true,
          title: true,
          postType: true,
          status: true,
          updatedAt: true,
          publishedAt: true,
          stats: { select: { likes: true, comments: true, reshares: true } },
        },
      }),
      this.prisma.auditLog.findMany({
        where: { entityType: accountType, entityId: accountId, action: { in: VISIBLE_AUDIT_ACTIONS } },
        orderBy: { timestamp: 'desc' },
        take: DASHBOARD_RECENT_ACTIVITY,
        select: { action: true, timestamp: true, newValue: true },
      }),
      this.prisma.post.findMany({
        where: { ...ownPosts, status: 'published', publishedAt: { not: null } },
        orderBy: { publishedAt: 'desc' },
        take: DASHBOARD_RECENT_ACTIVITY,
        select: { id: true, title: true, publishedAt: true },
      }),
      this.prisma.post.findMany({
        where: { ...ownPosts, status: 'published' },
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        take: DASHBOARD_TOP_POOL,
        select: {
          id: true,
          title: true,
          postType: true,
          publishedAt: true,
          stats: { select: { likes: true, comments: true, reshares: true } },
        },
      }),
    ]);

    const trend = buildTrend(dailyRows, since, DASHBOARD_TREND_DAYS);
    const week = {
      current: sumWeek(trend.slice(-7)),
      previous: sumWeek(trend.slice(-14, -7)),
    };

    const topPosts: DashboardTopPost[] = topPool
      .map((post) => {
        const likes = post.stats?.likes ?? 0;
        const comments = post.stats?.comments ?? 0;
        const reshares = post.stats?.reshares ?? 0;
        return {
          id: post.id,
          title: post.title,
          postType: post.postType,
          publishedAt: post.publishedAt,
          likes,
          comments,
          reshares,
          score: likes + 2 * comments + 3 * reshares,
        };
      })
      .filter((post) => post.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score || (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
      )
      .slice(0, DASHBOARD_TOP_POSTS);

    const activity: DashboardActivity[] = [
      ...auditRows.map((row) => auditActivity(row.action, row.timestamp, row.newValue)),
      ...publishedPosts.map((post) => ({
        kind: 'post_published' as const,
        at: post.publishedAt as Date,
        postId: post.id,
        title: post.title,
      })),
    ]
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, DASHBOARD_RECENT_ACTIVITY);

    return {
      kind: accountType,
      accountId,
      viewer: { name: user?.fullName ?? '', designation, role: 'admin' },
      members: { active: members },
      posts: { published: stats?.postsPublished ?? 0, drafts: stats?.postsDraft ?? 0 },
      engagement: {
        likes: Number(stats?.likes ?? 0),
        comments: Number(stats?.comments ?? 0),
        reshares: Number(stats?.reshares ?? 0),
      },
      followers: accountType === 'organization' ? Number(stats?.followers ?? 0) : null,
      applications: { total: stats?.applications ?? 0, pending: stats?.applicationsPending ?? 0 },
      people: { current: stats?.peopleCurrent ?? 0, past: stats?.peoplePast ?? 0 },
      associations:
        accountType === 'institution'
          ? { active: stats?.associationsActive ?? 0, pending: stats?.associationsPending ?? 0 }
          : null,
      trend,
      week,
      topPosts,
      credits: { balance, recent: recentCredits },
      recentPosts: recentPosts.map(({ stats: postStats, ...post }) => ({
        ...post,
        likes: postStats?.likes ?? 0,
        comments: postStats?.comments ?? 0,
        reshares: postStats?.reshares ?? 0,
      })),
      activity,
    };
  }

  /** The verification status page: current state and its full history. */
  async verification(userId: string, accountType: OrgAccountType): Promise<OrgVerificationView> {
    const { accountId } = await this.membership(userId, accountType);
    const select = { status: true, verified: true, domain: true, rejectionReason: true, createdAt: true };

    const [entity, rows] = await Promise.all([
      accountType === 'organization'
        ? this.prisma.organization.findUnique({ where: { id: accountId }, select })
        : this.prisma.institution.findUnique({ where: { institutionId: accountId }, select }),
      this.prisma.auditLog.findMany({
        where: { entityType: accountType, entityId: accountId, action: { in: VISIBLE_AUDIT_ACTIONS } },
        orderBy: { timestamp: 'desc' },
        take: VERIFICATION_HISTORY_MAX,
        select: { action: true, timestamp: true, newValue: true },
      }),
    ]);
    if (!entity) throw new NotFoundException(ORG_PROFILE_MESSAGES.NOT_FOUND);

    const history = rows.map(
      (row) => auditActivity(row.action, row.timestamp, row.newValue) as VerificationEvent,
    );
    // The earliest proof of the domain (history is newest first).
    const domainVerifiedAt =
      [...history].reverse().find((event) => event.kind === 'domain_verified')?.at ?? null;

    return {
      kind: accountType,
      status: entity.status,
      verified: entity.verified,
      domain: entity.domain,
      statusReason: entity.rejectionReason,
      method: 'work_email_domain',
      registeredAt: entity.createdAt,
      domainVerifiedAt,
      history,
    };
  }

  /**
   * The organisation (or institution) the caller is the active admin of, with
   * their designation. Same rule as RbacService.findActiveOrgAdmin /
   * findActiveInstitutionAdmin, which return only the id.
   */
  /**
   * Insights for the feed's "Our posts": likes, reviews, reshares and active
   * applications per post, read from the trigger-kept post_stats (no count).
   * Only posts of the caller's own account are answered; any other id is left
   * out, so the route cannot be used to read another account's figures.
   */
  async postInsights(
    userId: string,
    accountType: OrgAccountType,
    postIds: string[],
  ): Promise<{ insights: Record<string, { likes: number; comments: number; reshares: number; applications: number }> }> {
    const { accountId } = await this.membership(userId, accountType);
    if (postIds.length === 0) return { insights: {} };
    const rows = await this.prisma.post.findMany({
      where: { id: { in: postIds }, accountType, accountId, deletedAt: null },
      select: { id: true, stats: { select: { likes: true, comments: true, reshares: true, applications: true } } },
      take: POST_INSIGHTS_MAX,
    });
    const insights: Record<string, { likes: number; comments: number; reshares: number; applications: number }> = {};
    for (const row of rows) {
      insights[row.id] = {
        likes: row.stats?.likes ?? 0,
        comments: row.stats?.comments ?? 0,
        reshares: row.stats?.reshares ?? 0,
        applications: row.stats?.applications ?? 0,
      };
    }
    return { insights };
  }

  private async membership(userId: string, accountType: OrgAccountType): Promise<Membership> {
    const where = { userId, role: 'admin', status: 'active' };
    const row =
      accountType === 'organization'
        ? await this.prisma.orgMember
            .findFirst({ where, select: { orgId: true, designation: true } })
            .then((m) => m && { accountId: m.orgId, designation: m.designation })
        : await this.prisma.institutionMember
            .findFirst({ where, select: { institutionId: true, designation: true } })
            .then((m) => m && { accountId: m.institutionId, designation: m.designation });
    if (!row) throw new NotFoundException(ORG_PROFILE_MESSAGES.NOT_FOUND);
    return row;
  }

  /** The account's balance from the credit_balances view (sum of its ledger). */
  private async balanceOf(accountType: OrgAccountType, accountId: string): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ balance: number }[]>`
      SELECT balance FROM credit_balances
      WHERE account_type = ${accountType} AND account_id = ${accountId}::uuid`;
    return rows.length === 0 ? 0 : rows[0].balance;
  }
}

/** One audit row as the organisation sees it. Only the reason is passed on. */
function auditActivity(action: string, at: Date, newValue: unknown): DashboardActivity {
  const value = (newValue ?? {}) as { action?: string; reason?: string | null };
  switch (action) {
    case 'org_register':
      return { kind: 'registered', at };
    case 'org_domain_verified':
      return { kind: 'domain_verified', at };
    case 'approve':
      // Reinstating a suspended organisation is audited as 'approve'.
      return { kind: value.action === 'reinstate' ? 'reinstated' : 'approved', at };
    case 'reject':
      return { kind: 'rejected', at, reason: value.reason ?? null };
    default:
      return { kind: 'suspended', at, reason: value.reason ?? null };
  }
}

/** Today's date in India, as a UTC-midnight Date (the shape a Postgres DATE maps to). */
export function istToday(now: Date = new Date()): Date {
  const ist = new Date(now.getTime() + (5 * 60 + 30) * 60 * 1000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
}

function addDays(day: Date, n: number): Date {
  return new Date(day.getTime() + n * 24 * 60 * 60 * 1000);
}

/** Zero-fills the missing days so the chart always has `days` bars, oldest first. */
export function buildTrend(
  rows: {
    day: Date;
    likes: number;
    comments: number;
    reshares: number;
    follows: number;
    postsPublished: number;
    applications?: number;
  }[],
  since: Date,
  days: number,
): DashboardTrendDay[] {
  const byDay = new Map(rows.map((row) => [row.day.toISOString().slice(0, 10), row]));
  return Array.from({ length: days }, (_, i) => {
    const key = addDays(since, i).toISOString().slice(0, 10);
    const row = byDay.get(key);
    return {
      day: key,
      likes: row?.likes ?? 0,
      comments: row?.comments ?? 0,
      reshares: row?.reshares ?? 0,
      follows: row?.follows ?? 0,
      posts: row?.postsPublished ?? 0,
      applications: row?.applications ?? 0,
    };
  });
}

function sumWeek(days: DashboardTrendDay[]): DashboardWeek {
  return days.reduce(
    (acc, d) => ({
      likes: acc.likes + d.likes,
      comments: acc.comments + d.comments,
      reshares: acc.reshares + d.reshares,
      follows: acc.follows + d.follows,
      posts: acc.posts + d.posts,
      applications: acc.applications + d.applications,
    }),
    { likes: 0, comments: 0, reshares: 0, follows: 0, posts: 0, applications: 0 },
  );
}
