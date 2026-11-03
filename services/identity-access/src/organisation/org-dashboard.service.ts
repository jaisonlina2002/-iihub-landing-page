import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { ORG_PROFILE_MESSAGES } from './organisation.constants';

export type OrgAccountType = 'organization' | 'institution';

/** How many posts, credit entries and activity items the dashboard lists. */
export const DASHBOARD_RECENT_POSTS = 10;
export const DASHBOARD_RECENT_CREDITS = 5;
export const DASHBOARD_RECENT_ACTIVITY = 10;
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

    const [
      user,
      members,
      byStatus,
      likes,
      reshares,
      comments,
      balance,
      recentCredits,
      recentPosts,
      auditRows,
      publishedPosts,
    ] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } }),
      accountType === 'organization'
        ? this.prisma.orgMember.count({ where: { orgId: accountId, status: 'active' } })
        : this.prisma.institutionMember.count({ where: { institutionId: accountId, status: 'active' } }),
      this.prisma.post.groupBy({ by: ['status'], where: ownPosts, _count: { _all: true } }),
      this.prisma.postLike.count({ where: { post: ownPosts } }),
      this.prisma.postReshare.count({ where: { post: ownPosts } }),
      this.prisma.postComment.count({ where: { deletedAt: null, post: ownPosts } }),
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
          _count: {
            select: {
              likes: true,
              reshares: true,
              comments: { where: { deletedAt: null } },
            },
          },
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
    ]);

    const countOf = (status: string) =>
      byStatus.find((row) => row.status === status)?._count._all ?? 0;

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
      posts: { published: countOf('published'), drafts: countOf('draft') },
      engagement: { likes, comments, reshares },
      credits: { balance, recent: recentCredits },
      recentPosts: recentPosts.map(({ _count, ...post }) => ({
        ...post,
        likes: _count.likes,
        comments: _count.comments,
        reshares: _count.reshares,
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
