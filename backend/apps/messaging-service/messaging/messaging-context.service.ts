import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { canViewPublished, viewerScope } from '../../feed-service/posts/post-visibility';

/** One verified fact in the thread header (spec S4). Never an unverified claim. */
export interface TrustFact {
  kind: 'verified_student' | 'final_year' | 'verified_org_admin' | 'verified_institution_admin' | 'connected_since' | 'mutual_connections';
  label: string;
}

/** The post a conversation is about (spec S3); `available: false` once it is removed or hidden. */
export type ContextCard =
  | { type: 'post'; id: string; available: true; title: string; postType: string }
  | { type: 'post'; id: string; available: false };

/** Mutual connections are counted up to here; above it the strip says "50+". */
const MUTUAL_CAP = 50;

const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/**
 * The verified facts and the pinned card at the top of a thread. Read when a
 * thread is opened (not on the inbox list), bounded queries only.
 */
@Injectable()
export class MessagingContextService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Verified facts about `otherId`, as `viewerId` may see them. A private
   * profile shows none (privacy baseline rule 4: only what the person made
   * public). Connection facts are about the pair, so they always show.
   */
  async trustStrip(viewerId: string, otherId: string, now: Date = new Date()): Promise<TrustFact[]> {
    const person = await this.prisma.user.findUnique({ where: { id: otherId }, select: { visibility: true } });
    const facts: TrustFact[] = [];

    if (person?.visibility === 'public') {
      const [school, orgAdmin, instAdmin] = await Promise.all([
        this.prisma.userEducation.findFirst({
          where: { userId: otherId, verifiedAt: { not: null } },
          orderBy: [{ endYear: { sort: 'desc', nulls: 'first' } }],
          select: { institutionName: true, endYear: true },
        }),
        this.prisma.orgMember.findFirst({
          where: { userId: otherId, role: 'admin', status: 'active', org: { verified: true, deletedAt: null } },
          select: { org: { select: { legalName: true } } },
        }),
        this.prisma.institutionMember.findFirst({
          where: { userId: otherId, role: 'admin', status: 'active', institution: { verified: true, deletedAt: null } },
          select: { institution: { select: { name: true } } },
        }),
      ]);
      if (school) {
        facts.push({ kind: 'verified_student', label: `Verified student · ${school.institutionName}` });
        if (school.endYear === now.getFullYear()) facts.push({ kind: 'final_year', label: 'Final year' });
      }
      if (orgAdmin) facts.push({ kind: 'verified_org_admin', label: `Verified organisation admin · ${orgAdmin.org.legalName}` });
      if (instAdmin) facts.push({ kind: 'verified_institution_admin', label: `Verified institution admin · ${instAdmin.institution.name}` });
    }

    const connection = await this.prisma.userConnection.findFirst({
      where: {
        status: 'accepted',
        OR: [
          { requesterId: viewerId, addresseeId: otherId },
          { requesterId: otherId, addresseeId: viewerId },
        ],
      },
      select: { updatedAt: true },
    });
    if (connection) facts.push({ kind: 'connected_since', label: `Connected since ${MONTH.format(connection.updatedAt)}` });

    const mutual = await this.mutualConnections(viewerId, otherId);
    if (mutual > 0) {
      const shown = mutual >= MUTUAL_CAP ? `${MUTUAL_CAP}+` : String(mutual);
      facts.push({ kind: 'mutual_connections', label: `${shown} mutual connection${mutual === 1 ? '' : 's'}` });
    }
    return facts;
  }

  /** The pinned post, re-checked through the one post-visibility rule on every read. */
  async contextCard(viewerId: string, contextType: string | null, contextId: string | null): Promise<ContextCard | null> {
    if (contextType !== 'post' || !contextId) return null;
    const post = await this.prisma.post.findUnique({
      where: { id: contextId },
      select: { id: true, title: true, postType: true, status: true, deletedAt: true, audience: true, accountType: true, accountId: true },
    });
    if (!post || !canViewPublished(await viewerScope(this.prisma, viewerId), post)) return { type: 'post', id: contextId, available: false };
    return { type: 'post', id: post.id, available: true, title: post.title ?? 'Untitled post', postType: post.postType };
  }

  /** People connected to both, counted up to MUTUAL_CAP (bounded by each person's own connections). */
  private async mutualConnections(a: string, b: string): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ n: number }[]>`
      WITH mine AS (
        SELECT CASE WHEN requester_id = ${a}::uuid THEN addressee_id ELSE requester_id END AS other
          FROM user_connections
         WHERE status = 'accepted' AND (requester_id = ${a}::uuid OR addressee_id = ${a}::uuid)
      ), theirs AS (
        SELECT CASE WHEN requester_id = ${b}::uuid THEN addressee_id ELSE requester_id END AS other
          FROM user_connections
         WHERE status = 'accepted' AND (requester_id = ${b}::uuid OR addressee_id = ${b}::uuid)
      )
      SELECT count(*)::int AS n FROM (SELECT other FROM mine INTERSECT SELECT other FROM theirs LIMIT ${MUTUAL_CAP}) m`;
    return rows[0]?.n ?? 0;
  }
}
