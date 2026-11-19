import type { Prisma } from '../generated/prisma/client';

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
