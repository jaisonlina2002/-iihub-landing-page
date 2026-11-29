import type { Prisma } from '../../../libs/database/generated/prisma/client';

/** Feed visibility is decided here and only here (M2-5-PST-09).
 *
 * The rule:
 * - a published, not-deleted post with audience 'public' is readable by every
 *   signed-in member;
 * - a post with audience 'institution' (institutions only, Institution
 *   Workspace) is readable only by the publishing institution's own active
 *   members and by people with an ACTIVE association to it. Pending,
 *   rejected, withdrawn or removed associations do not count.
 * - drafts and deleted posts are never readable through the feed routes.
 *
 * Every read path (feed, page posts, detail, attachments, document access,
 * comments, likes, reshares, applications, search, activity) asks the viewer's
 * scope once and applies `canViewPublished` (one row) or `visiblePostWhere`
 * (a list). A post the viewer may not read answers exactly like a missing one.
 *
 * Open product questions (deliberately unanswered here):
 * - everyone vs connections only
 * - do profile privacy settings (profile_visibility) apply to posts
 * - any ranking beyond newest-first (published_at desc)
 * - can anonymous visitors see published posts (today: no session, no feed)
 */

export const POST_AUDIENCES = ['public', 'institution'] as const;
export type PostAudience = (typeof POST_AUDIENCES)[number];

/** The institutions whose institution-only posts this viewer may read. */
export interface ViewerScope {
  institutionIds: readonly string[];
}

/** A scope that sees public posts only (system jobs, unknown viewers). */
export const PUBLIC_ONLY: ViewerScope = { institutionIds: [] };

type ScopeReader = {
  institutionAssociation: Pick<Prisma.TransactionClient['institutionAssociation'], 'findMany'>;
  institutionMember: Pick<Prisma.TransactionClient['institutionMember'], 'findMany'>;
};

/** Hard cap on the institutions one person can be inside of (bounded read). */
const SCOPE_MAX = 50;

/**
 * Two small indexed reads (institution_associations by user, and
 * institution_members by user), bounded. Called once per request.
 */
export async function viewerScope(prisma: ScopeReader, userId: string | null | undefined): Promise<ViewerScope> {
  if (!userId) return PUBLIC_ONLY;
  const [associations, memberships] = await Promise.all([
    prisma.institutionAssociation.findMany({
      where: { userId, status: 'active' },
      select: { institutionId: true },
      take: SCOPE_MAX,
    }),
    prisma.institutionMember.findMany({
      where: { userId, status: 'active' },
      select: { institutionId: true },
      take: SCOPE_MAX,
    }),
  ]);
  const ids = new Set<string>();
  for (const row of associations) ids.add(row.institutionId);
  for (const row of memberships) ids.add(row.institutionId);
  return { institutionIds: [...ids] };
}

/** One row: may this viewer read this post through a reader route? */
export function canViewPublished(
  scope: ViewerScope,
  post: {
    status: string;
    deletedAt: Date | null;
    audience?: string | null;
    accountType?: string | null;
    accountId?: string | null;
  },
): boolean {
  if (post.status !== 'published' || post.deletedAt !== null) return false;
  return canViewAudience(scope, post);
}

/**
 * The audience half on its own, for a row whose query already asked for a
 * published, not-deleted post.
 */
export function canViewAudience(
  scope: ViewerScope,
  post: { audience?: string | null; accountType?: string | null; accountId?: string | null },
): boolean {
  if (!post.audience || post.audience === 'public') return true;
  return (
    post.audience === 'institution' &&
    post.accountType === 'institution' &&
    typeof post.accountId === 'string' &&
    scope.institutionIds.includes(post.accountId)
  );
}

/** A list: the audience half of the rule, to AND into a post query. */
export function visiblePostWhere(scope: ViewerScope): Prisma.PostWhereInput {
  if (scope.institutionIds.length === 0) return { audience: 'public' };
  return {
    OR: [
      { audience: 'public' },
      { audience: 'institution', accountType: 'institution', accountId: { in: [...scope.institutionIds] } },
    ],
  };
}

/** The same half for raw SQL over `posts p`. */
export function visiblePostSql(scope: ViewerScope, sql: typeof Prisma.sql): Prisma.Sql {
  if (scope.institutionIds.length === 0) return sql`p.audience = 'public'`;
  return sql`(p.audience = 'public' OR (p.audience = 'institution' AND p.account_type = 'institution' AND p.account_id = ANY(${[...scope.institutionIds]}::uuid[])))`;
}

/**
 * Only posts in these two categories can be put behind an NDA: Academic &
 * Research and Ventures & Innovation. Event, the Talent/Opportunity roles and
 * the Ecosystem types (hackathons, competitions, funding, lab resources) are
 * never gated - even if a stray `accessPolicy` says NDA_REQUIRED. This keeps
 * NDA protection on the IP-bearing work (projects, research, startups) and
 * off public notices and events.
 */
const NDA_POST_TYPES = new Set([
  // academic_research
  'ug_stem_project',
  'pg_project',
  'thesis',
  'research_paper',
  // ventures_innovation (event is deliberately excluded)
  'startup_idea',
  'startup_venture',
  'problem_statement',
]);

export const LIFECYCLE_STATUSES = ['IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const;
export type LifecycleStatus = (typeof LIFECYCLE_STATUSES)[number];

export const IP_PROTECTION_VALUES = ['NONE', 'COPYRIGHT', 'TRADE_SECRET', 'PATENT_PENDING', 'PATENTED', 'OPEN_SOURCE'] as const;
export type IpProtection = (typeof IP_PROTECTION_VALUES)[number];

export const ACCESS_POLICY_VALUES = ['PUBLIC', 'NDA_REQUIRED'] as const;
export type AccessPolicy = (typeof ACCESS_POLICY_VALUES)[number];

export const PROJECT_STAGES_BY_TYPE: Record<string, readonly string[]> = {
  ug_stem_project: ['Idea', 'Development', 'Prototype', 'Testing', 'Completed'],
  pg_project: ['Research', 'Development', 'Analysis', 'Results', 'Completed'],
  thesis: ['Proposal', 'Research', 'Writing', 'Submitted', 'Completed'],
  research_paper: ['Research', 'Drafting', 'Submitted', 'Published'],
  startup_idea: ['Idea', 'Validation', 'Planning', 'Prototype'],
  startup_venture: ['Development', 'Alpha', 'Beta', 'Pilot', 'Launched'],
  problem_statement: ['Open', 'In Progress', 'Solution Proposed', 'Resolved'],
};

export function isLifecycleStatusValid(value: unknown): value is LifecycleStatus {
  return typeof value === 'string' && (LIFECYCLE_STATUSES as readonly string[]).includes(value);
}

export function isIpProtectionValid(value: unknown): value is IpProtection {
  return typeof value === 'string' && (IP_PROTECTION_VALUES as readonly string[]).includes(value);
}

export function isAccessPolicyValid(value: unknown): value is AccessPolicy {
  return typeof value === 'string' && (ACCESS_POLICY_VALUES as readonly string[]).includes(value);
}

export function validStagesForType(postType: string): readonly string[] {
  return PROJECT_STAGES_BY_TYPE[postType] ?? [];
}

export function isProjectStageValid(postType: string, value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return validStagesForType(postType).includes(value);
}

/**
 * The NDA rule (project plan objective #5: "All IP-sensitive content
 * NDA-gated, never publicly accessible"), the one place it lives. A project
 * post's `details.accessPolicy` decides: "PUBLIC" (any case, trimmed) is open,
 * anything else that is present - NDA_REQUIRED, an unknown value, null, empty
 * or whitespace - is gated (fail closed). A post without the key is public;
 * existing posts were given the key by the 20261130000000 migration from the
 * older ip / patentStatus fields. IP protection never decides access by itself.
 * A gated post stays visible as a card: only its body, excerpt and files are
 * withheld. posts.search_tsv applies the same rule in SQL.
 */
export function isNdaGated(postType: string, details: unknown): boolean {
  if (!NDA_POST_TYPES.has(postType)) return false;
  if (!details || typeof details !== 'object' || Array.isArray(details)) return false;
  const record = details as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(record, 'accessPolicy')) return false;
  const v = typeof record['accessPolicy'] === 'string' ? record['accessPolicy'].trim().toLowerCase() : '';
  return v !== 'public';
}

/** True when a post type belongs to a category that may carry an NDA. */
export function isNdaEligibleType(postType: string): boolean {
  return NDA_POST_TYPES.has(postType);
}

/**
 * The Code & Document Hub (repository, drive, PDF and demo links) belongs to
 * the work a team builds: the four academic types and the two startup types,
 * as on the web's workspace.ts. Events, openings, mentoring, lab slots,
 * hackathons, challenges, funding and problem statements are different in
 * nature and carry no hub.
 */
export const HUB_POST_TYPES: ReadonlySet<string> = new Set([
  'ug_stem_project',
  'pg_project',
  'thesis',
  'research_paper',
  'startup_idea',
  'startup_venture',
]);
export const HUB_DETAIL_KEYS = ['documentPdfUrl', 'githubRepoUrl', 'googleDriveUrl', 'demoVideoUrl'] as const;

/** Removes the Code & Document Hub links from a type that has no hub; true when any were removed. */
export function dropHubLinks(postType: string, details: Record<string, unknown>): boolean {
  if (HUB_POST_TYPES.has(postType)) return false;
  let dropped = false;
  for (const key of HUB_DETAIL_KEYS) {
    if (key in details) {
      delete details[key];
      dropped = true;
    }
  }
  return dropped;
}

/**
 * The owner's consent to publish an NDA-gated post: the T&C box on the
 * composer (owner or authorised representative, consent to publish, the
 * early-disclosure warning). The value is the version of the wording they
 * ticked, so a new wording asks again. A gated post is never published, or
 * edited while live, without it.
 */
export const IP_CONSENT_KEY = 'ipPublicationConsent';
export const IP_CONSENT_VERSION = '2026-11-27';

export function hasIpConsent(details: unknown): boolean {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return false;
  return (details as Record<string, unknown>)[IP_CONSENT_KEY] === IP_CONSENT_VERSION;
}

/** Detail keys a locked viewer never receives: they link straight to the protected files. */
export const PROTECTED_DETAIL_KEYS = [
  'documentPdfUrl',
  'githubRepoUrl',
  'googleDriveUrl',
  'demoVideoUrl',
  'repo',
  'results',
  'doi',
  'archive',
  'deck',
  // Confidential IP / patent metadata (Phase 1a).
  'patentApplicationNumber',
  'patentGrantDate',
  'patentTitle',
  'patentNumber',
  'patentApplicationStatus',
  'patentJurisdiction',
  'patentFilingDate',
  'openSourceLicense',
  'ipPublicationConsent',
  'patentReadiness',
] as const;
