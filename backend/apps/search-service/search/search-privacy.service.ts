import { Injectable } from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { profileView } from '../../profile-service/people/profile-access';
import { NdaService } from '../../post-service/post/nda/nda.service';
import { canViewPublished, isNdaGated, viewerScope } from '../../feed-service/posts/post-visibility';

export function isMinor(dateOfBirth: Date | null | undefined): boolean {
  if (!(dateOfBirth instanceof Date) || Number.isNaN(dateOfBirth.getTime())) return true;
  const now = new Date();
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const month = now.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (month < 0 || (month === 0 && now.getUTCDate() < dateOfBirth.getUTCDate())) age -= 1;
  return age < 18;
}

type PersonHit = Record<string, unknown>;
type PostHit = Record<string, unknown>;
type OrgHit = Record<string, unknown>;

@Injectable()
export class SearchPrivacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly nda: NdaService,
  ) {}

  async recheckPeople(viewerId: string | null, hits: PersonHit[]): Promise<PersonHit[]> {
    if (hits.length === 0) return [];
    const ids = hits.map((h) => String(h.id)).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (ids.length === 0) return [];

    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        fullName: true,
        username: true,
        avatarUrl: true,
        location: true,
        accountRole: true,
        accountType: true,
        accountState: true,
        visibility: true,
        visibilityAudience: true,
        visibilityPeople: true,
        verificationBadge: true,
        deletedAt: true,
        dateOfBirth: true,
        employment: { orderBy: [{ endYear: 'desc' }, { startYear: 'desc' }], take: 1, select: { title: true, organisationName: true } },
      },
    });
    const byId = new Map(users.map((u) => [u.id, u]));

    const viewer = viewerId ? await this.prisma.user.findUnique({ where: { id: viewerId }, select: { id: true, username: true } }) : null;
    const blocked = viewerId ? await this.blockedSet(viewerId, ids) : new Set<string>();
    const connected = viewerId ? await this.connectedSet(viewerId, ids) : new Set<string>();
    const shares = viewerId ? await this.sharedGroups(viewerId, ids) : new Map<string, { college: boolean; school: boolean; work: boolean }>();

    const out: PersonHit[] = [];
    for (const hit of hits) {
      const id = String(hit.id);
      const user = byId.get(id);
      if (!user) continue;
      if (user.deletedAt !== null) continue;
      if (user.accountType !== 'individual') continue;
      if (user.accountState !== 'active') continue;
      if (viewerId && blocked.has(id)) continue;

      const minor = isMinor(user.dateOfBirth);
      if (minor && !viewerId) continue;

      const latest = user.employment[0];
      const headline = latest ? [latest.title, latest.organisationName].filter(Boolean).join(' · ') || null : null;

      // Minors/unknown age: name-only card, no personalised ranking signal in payload.
      if (minor) {
        out.push({
          id: user.id,
          fullName: user.fullName,
          username: user.username,
          avatarUrl: user.avatarUrl,
          location: null,
          personas: [],
          headline,
          verified: false,
        });
        continue;
      }

      const isSelf = viewerId === user.id;
      let view: 'full' | 'card' = 'full';
      if (!isSelf) {
        const share = shares.get(id) ?? { college: false, school: false, work: false };
        view = profileView(
          {
            visibility: user.visibility,
            visibilityAudience: user.visibilityAudience,
            visibilityPeople: user.visibilityPeople,
          },
          {
            username: viewer?.username ?? '',
            sharesCollege: share.college,
            sharesSchool: share.school,
            sharesWork: share.work,
            connected: connected.has(id),
          },
        );
      }

      if (view === 'card') {
        out.push({
          id: user.id,
          fullName: user.fullName,
          username: user.username,
          avatarUrl: user.avatarUrl,
          location: null,
          personas: [],
          headline,
          verified: false,
        });
        continue;
      }

      out.push({
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        avatarUrl: user.avatarUrl,
        location: user.location,
        personas: user.accountRole,
        headline,
        verified: user.verificationBadge,
      });
    }
    return out;
  }

  async recheckPosts(viewerId: string | null, hits: PostHit[]): Promise<PostHit[]> {
    if (hits.length === 0) return [];
    const ids = hits.map((h) => String(h.id)).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (ids.length === 0) return [];
    const posts = await this.prisma.post.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        postType: true,
        details: true,
        body: true,
        status: true,
        deletedAt: true,
        authorId: true,
        accountType: true,
        accountId: true,
        audience: true,
      },
    });
    const byId = new Map(posts.map((p) => [p.id, p]));
    const authorIds = Array.from(new Set(posts.map((p) => p.authorId)));
    const blocked = viewerId ? await this.blockedSet(viewerId, authorIds) : new Set<string>();
    const scope = await viewerScope(this.prisma, viewerId ?? null);

    const gatedRows = posts.filter((p) => isNdaGated(p.postType, p.details));
    const ndaStates =
      viewerId && gatedRows.length > 0
        ? await this.nda.statesFor(viewerId, gatedRows)
        : new Map<string, string>();

    const out: PostHit[] = [];
    for (const hit of hits) {
      const post = byId.get(String(hit.id));
      if (!post) continue;
      if (!canViewPublished(scope, post)) continue;
      if (viewerId && blocked.has(post.authorId)) continue;
      const gated = isNdaGated(post.postType, post.details);
      const state = ndaStates.get(post.id) ?? 'none';
      const locked = gated && (!viewerId || (state !== 'approved' && state !== 'owner'));
      const excerpt = locked
        ? null
        : (hit.excerpt ?? (typeof post.body === 'string' ? post.body.slice(0, 240) : null));
      out.push({ ...hit, excerpt });
    }
    return out;
  }

  async recheckOrgs(hits: OrgHit[]): Promise<OrgHit[]> {
    if (hits.length === 0) return [];
    const orgIds: string[] = [];
    const instIds: string[] = [];
    for (const hit of hits) {
      const kind = String(hit.kind ?? '');
      const id = String(hit.id ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) continue;
      if (kind === 'institution') instIds.push(id);
      else orgIds.push(id);
    }
    const [orgs, insts] = await Promise.all([
      orgIds.length ? this.prisma.organization.findMany({ where: { id: { in: orgIds } }, select: { id: true, deletedAt: true, status: true, slug: true } }) : Promise.resolve([]),
      instIds.length ? this.prisma.institution.findMany({ where: { institutionId: { in: instIds } }, select: { institutionId: true, deletedAt: true, status: true, slug: true } }) : Promise.resolve([]),
    ]);
    const ok = new Set<string>();
    for (const o of orgs) if (o.deletedAt === null && o.status === 'approved' && o.slug) ok.add(o.id);
    for (const i of insts) if (i.deletedAt === null && i.status === 'approved' && i.slug) ok.add(i.institutionId);
    return hits.filter((h) => ok.has(String(h.id)));
  }

  private async blockedSet(viewerId: string, otherIds: string[]): Promise<Set<string>> {
    if (otherIds.length === 0) return new Set();
    const rows = await this.prisma.userConnection.findMany({
      where: {
        status: 'blocked',
        OR: [
          { requesterId: viewerId, addresseeId: { in: otherIds } },
          { requesterId: { in: otherIds }, addresseeId: viewerId },
        ],
      },
      select: { requesterId: true, addresseeId: true },
    });
    const out = new Set<string>();
    for (const r of rows) out.add(r.requesterId === viewerId ? r.addresseeId : r.requesterId);
    return out;
  }

  private async connectedSet(viewerId: string, otherIds: string[]): Promise<Set<string>> {
    if (otherIds.length === 0) return new Set();
    const rows = await this.prisma.userConnection.findMany({
      where: {
        status: 'accepted',
        OR: [
          { requesterId: viewerId, addresseeId: { in: otherIds } },
          { requesterId: { in: otherIds }, addresseeId: viewerId },
        ],
      },
      select: { requesterId: true, addresseeId: true },
    });
    const out = new Set<string>();
    for (const r of rows) out.add(r.requesterId === viewerId ? r.addresseeId : r.requesterId);
    return out;
  }

  private async sharedGroups(viewerId: string, otherIds: string[]): Promise<Map<string, { college: boolean; school: boolean; work: boolean }>> {
    const map = new Map<string, { college: boolean; school: boolean; work: boolean }>();
    if (otherIds.length === 0) return map;
    const rows = await this.prisma.$queryRaw<Array<{ other_id: string; college: boolean; school: boolean; work: boolean }>>(Prisma.sql`
      SELECT other.id AS other_id,
        EXISTS (SELECT 1 FROM user_education a JOIN user_education b ON a.institution_id = b.institution_id
                 WHERE a.user_id = ${viewerId}::uuid AND b.user_id = other.id
                   AND a.institution_id IS NOT NULL
                   AND a.qualification_level NOT IN ('school', 'higher_secondary')
                   AND b.qualification_level NOT IN ('school', 'higher_secondary')) AS college,
        EXISTS (SELECT 1 FROM user_education a JOIN user_education b ON a.institution_id = b.institution_id
                 WHERE a.user_id = ${viewerId}::uuid AND b.user_id = other.id
                   AND a.institution_id IS NOT NULL
                   AND a.qualification_level IN ('school', 'higher_secondary')
                   AND b.qualification_level IN ('school', 'higher_secondary')) AS school,
        EXISTS (SELECT 1 FROM user_employment a JOIN user_employment b ON a.organization_id = b.organization_id
                 WHERE a.user_id = ${viewerId}::uuid AND b.user_id = other.id
                   AND a.organization_id IS NOT NULL) AS work
      FROM (SELECT unnest(${otherIds}::uuid[]) AS id) other
    `);
    for (const r of rows) map.set(r.other_id, { college: r.college, school: r.school, work: r.work });
    return map;
  }
}
