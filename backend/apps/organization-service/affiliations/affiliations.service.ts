import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { AuditService } from '../../../libs/audit/audit.service';
import { istToday } from '../organisation/org-dashboard.service';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';

export type PageKind = 'organization' | 'institution';

/** Picker results per search. */
export const PAGE_SEARCH_LIMIT = 8;
/** People per page of the People tab / admin list. */
export const PEOPLE_DEFAULT = 20;
export const PEOPLE_MAX = 50;

/** A page a profile entry can link to. */
export interface PageRef {
  kind: PageKind;
  id: string;
  slug: string | null;
  name: string;
  logoUrl: string | null;
  city: string | null;
}

export interface PersonOnPage {
  userId: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  /** The person's verified work-email tick. */
  verified: boolean;
  relation: 'employee' | 'student';
  title: string | null;
  current: boolean;
  startYear: number | null;
  endYear: number | null;
}

export const AFFILIATION_MESSAGES = {
  PAGE_NOT_FOUND: 'That organisation or institution page was not found.',
  BOTH_LINKS: 'An experience can link to an organisation or an institution, not both.',
  NOT_ADMIN: 'Only the page admin can manage its people.',
  PERSON_NOT_FOUND: 'That person is not linked to your page.',
  BAD_CURSOR: 'That page cursor is not valid.',
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cursor: base64url of "<current 0|1>|<updated_at ms>|<user id>". */
export function encodePeopleCursor(row: { current: boolean; updatedAt: Date; userId: string }): string {
  return Buffer.from(`${row.current ? 1 : 0}|${row.updatedAt.getTime()}|${row.userId}`, 'utf8').toString('base64url');
}

export function decodePeopleCursor(raw: string): { current: boolean; updatedAt: Date; userId: string } {
  const [c, ms, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  if ((c !== '0' && c !== '1') || !/^\d{1,15}$/.test(ms ?? '') || !UUID.test(id ?? '')) {
    throw new BadRequestException(AFFILIATION_MESSAGES.BAD_CURSOR);
  }
  return { current: c === '1', updatedAt: new Date(Number(ms)), userId: id };
}

/**
 * The day a person may first be listed on a People tab: their 18th birthday.
 * Null when the date of birth is unknown - unknown age is never listed
 * (docs/legal/india-privacy-baseline.md rule 5, same as isAdult()).
 */
export function listableFrom(dateOfBirth: Date | null | undefined): Date | null {
  if (!dateOfBirth) return null;
  return new Date(Date.UTC(dateOfBirth.getUTCFullYear() + 18, dateOfBirth.getUTCMonth(), dateOfBirth.getUTCDate()));
}

/** The current IST calendar year (education running into this year is current). */
function istYear(now: Date = new Date()): number {
  return new Date(now.getTime() + (5 * 60 + 30) * 60 * 1000).getUTCFullYear();
}

type Tx = Prisma.TransactionClient;

const activeRowWhere = (importId: string | null) => ({
  reviewState: 'active',
  OR: [
    { source: 'manual' },
    ...(importId ? [{ source: 'resume', resumeImportId: importId }] : []),
  ],
});

interface Candidate {
  relation: 'employee' | 'student';
  title: string | null;
  current: boolean;
  startYear: number | null;
  endYear: number | null;
}

/**
 * LinkedIn-style links between people and organisation / institution pages.
 *
 * A profile experience or education entry may name a page (organizationId /
 * institutionId). The link is self-declared and shows at once on the page's
 * People tab; the page admin can remove it, which also stops that person
 * re-linking the page (affiliation_removals). Only approved, not-deleted pages
 * can be linked.
 */
@Injectable()
export class AffiliationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /* ------------------------------------------------------------ picker */

  /**
   * Approved pages whose name contains `q` (case-insensitive), for the
   * profile picker. Two characters minimum; served by the trigram name
   * indexes (search_trigram_indexes migration). Bounded to PAGE_SEARCH_LIMIT.
   */
  async searchPages(q: string, kind?: PageKind): Promise<{ pages: PageRef[] }> {
    const term = q.trim().toLowerCase();
    if (term.length < 2) return { pages: [] };
    const take = PAGE_SEARCH_LIMIT;

    // lower(name) LIKE, not Prisma's `contains, mode: insensitive` (ILIKE on the raw column): the trigram
    // indexes are on lower(name) WHERE deleted_at IS NULL, and only this form of the predicate can use them.
    // % and _ typed by the person are matched literally (LIKE's default escape is the backslash).
    const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    type Row = { id: string; slug: string | null; name: string; logoUrl: string | null; city: string | null };
    const [orgs, insts] = await Promise.all([
      kind === 'institution'
        ? ([] as Row[])
        : this.prisma.$queryRaw<Row[]>(Prisma.sql`
            SELECT id, slug, legal_name AS name, logo_url AS "logoUrl", city
              FROM organizations
             WHERE deleted_at IS NULL AND status = 'approved' AND lower(legal_name) LIKE ${like}
             ORDER BY legal_name ASC, id ASC
             LIMIT ${take}`),
      kind === 'organization'
        ? ([] as Row[])
        : this.prisma.$queryRaw<Row[]>(Prisma.sql`
            SELECT institution_id AS id, slug, name, logo_url AS "logoUrl", city
              FROM institutions
             WHERE deleted_at IS NULL AND status = 'approved' AND lower(name) LIKE ${like}
             ORDER BY name ASC, institution_id ASC
             LIMIT ${take}`),
    ]);

    const pages: PageRef[] = [
      ...orgs.map((o) => ({ kind: 'organization' as const, ...o })),
      ...insts.map((i) => ({ kind: 'institution' as const, ...i })),
    ]
      // Names that start with the term first, then alphabetical.
      .sort((a, b) => {
        const sa = a.name.toLowerCase().startsWith(term) ? 0 : 1;
        const sb = b.name.toLowerCase().startsWith(term) ? 0 : 1;
        return sa - sb || a.name.localeCompare(b.name);
      })
      .slice(0, take);
    return { pages };
  }

  /* ------------------------------------------------------------ profile save */

  /**
   * Checks the page links a profile save asks for, before the write. Unknown
   * or unapproved pages are a 400. A page whose admin removed this person is
   * returned in `blocked`: the entry is saved as plain text, not linked.
   */
  async checkLinks(
    userId: string,
    links: { organizationId?: string | null; institutionId?: string | null }[],
  ): Promise<{ blocked: Set<string> }> {
    const orgIds = new Set<string>();
    const instIds = new Set<string>();
    for (const link of links) {
      if (link.organizationId && link.institutionId) throw new BadRequestException(AFFILIATION_MESSAGES.BOTH_LINKS);
      if (link.organizationId) orgIds.add(link.organizationId);
      if (link.institutionId) instIds.add(link.institutionId);
    }
    if (orgIds.size === 0 && instIds.size === 0) return { blocked: new Set() };

    const [orgs, insts, removals] = await Promise.all([
      orgIds.size
        ? this.prisma.organization.findMany({
            where: { id: { in: [...orgIds] }, status: 'approved', deletedAt: null },
            select: { id: true },
          })
        : [],
      instIds.size
        ? this.prisma.institution.findMany({
            where: { institutionId: { in: [...instIds] }, status: 'approved', deletedAt: null },
            select: { institutionId: true },
          })
        : [],
      this.prisma.affiliationRemoval.findMany({
        where: { userId, accountId: { in: [...orgIds, ...instIds] } },
        select: { accountType: true, accountId: true },
      }),
    ]);
    if (orgs.length !== orgIds.size || insts.length !== instIds.size) {
      throw new BadRequestException(AFFILIATION_MESSAGES.PAGE_NOT_FOUND);
    }
    return { blocked: new Set(removals.map((r) => `${r.accountType}:${r.accountId}`)) };
  }

  /**
   * Rebuilds one person's org_affiliations from their saved experience and
   * education rows. Called inside the profile-save transaction, so the People
   * tab never disagrees with the profile. Bounded by the profile's entry caps.
   * Rows that did not change are not rewritten (no counter churn).
   */
  async syncUser(tx: Tx, userId: string): Promise<void> {
    const importRow = await tx.resumeImport.findFirst({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    const importId = importRow?.id ?? null;
    const active = activeRowWhere(importId);
    const [user, jobs, schools, existing] = await Promise.all([
      tx.user.findUnique({ where: { id: userId }, select: { visibility: true, dateOfBirth: true } }),
      tx.userEmployment.findMany({
        where: {
          userId,
          ...active,
          AND: [{ OR: [{ organizationId: { not: null } }, { institutionId: { not: null } }] }],
        },
        select: { organizationId: true, institutionId: true, title: true, startYear: true, endYear: true },
      }),
      tx.userEducation.findMany({
        where: { userId, ...active, institutionId: { not: null } },
        select: { institutionId: true, degreeField: true, qualificationLevel: true, startYear: true, endYear: true },
      }),
      tx.orgAffiliation.findMany({ where: { userId } }),
    ]);
    if (!user) return;
    const isPublic = user.visibility === 'public';
    const adultFrom = listableFrom(user.dateOfBirth);
    const thisYear = istYear();

    // One candidate per page: current beats past, then work beats study,
    // then the latest start.
    const best = new Map<string, Candidate & { accountType: string; accountId: string }>();
    const offer = (accountType: string, accountId: string, c: Candidate) => {
      const key = `${accountType}:${accountId}`;
      const prev = best.get(key);
      const rank = (x: Candidate) => [x.current ? 1 : 0, x.relation === 'employee' ? 1 : 0, x.startYear ?? 0];
      if (!prev) {
        best.set(key, { accountType, accountId, ...c });
        return;
      }
      const [a, b] = [rank(c), rank(prev)];
      for (let i = 0; i < a.length; i += 1) {
        if (a[i] !== b[i]) {
          if (a[i] > b[i]) best.set(key, { accountType, accountId, ...c });
          return;
        }
      }
    };

    for (const job of jobs) {
      const candidate: Candidate = {
        relation: 'employee',
        title: job.title,
        current: job.endYear === null,
        startYear: job.startYear,
        endYear: job.endYear,
      };
      if (job.organizationId) offer('organization', job.organizationId, candidate);
      if (job.institutionId) offer('institution', job.institutionId, candidate);
    }
    for (const school of schools) {
      offer('institution', school.institutionId as string, {
        relation: 'student',
        title: school.degreeField ?? null,
        current: school.endYear === null || school.endYear >= thisYear,
        startYear: school.startYear,
        endYear: school.endYear,
      });
    }

    const keep = new Set(best.keys());
    const stale = existing.filter((row) => !keep.has(`${row.accountType}:${row.accountId}`));
    for (const row of stale) {
      await tx.orgAffiliation.delete({
        where: { accountType_accountId_userId: { accountType: row.accountType, accountId: row.accountId, userId } },
      });
      // The person's own choice to stop being listed: ids only, no personal data.
      await this.audit.logAction(
        { actorId: userId, actorType: 'user', action: 'affiliation_unlink', entityType: row.accountType, entityId: row.accountId },
        tx,
      );
    }

    const now = new Date();
    for (const c of best.values()) {
      const prev = existing.find((row) => row.accountType === c.accountType && row.accountId === c.accountId);
      const data = {
        relation: c.relation,
        title: c.title,
        current: c.current,
        startYear: c.startYear,
        endYear: c.endYear,
        isPublic,
        listableFrom: adultFrom,
      };
      if (!prev) {
        await tx.orgAffiliation.create({ data: { accountType: c.accountType, accountId: c.accountId, userId, ...data } });
        await this.audit.logAction(
          {
            actorId: userId,
            actorType: 'user',
            action: 'affiliation_link',
            entityType: c.accountType,
            entityId: c.accountId,
            newValue: { relation: c.relation, current: c.current },
          },
          tx,
        );
      } else if (
        prev.relation !== data.relation ||
        prev.title !== data.title ||
        prev.current !== data.current ||
        prev.startYear !== data.startYear ||
        prev.endYear !== data.endYear ||
        prev.isPublic !== data.isPublic ||
        (prev.listableFrom?.getTime() ?? null) !== (data.listableFrom?.getTime() ?? null)
      ) {
        await tx.orgAffiliation.update({
          where: { accountType_accountId_userId: { accountType: c.accountType, accountId: c.accountId, userId } },
          data: { ...data, updatedAt: now },
        });
      }
    }
  }

  /* ------------------------------------------------------------ People tab */

  /**
   * The People tab of a page, for signed-in viewers. Lists only public
   * profiles of people known to be 18 or older (a private profile never
   * reveals its workplace here, and no child is listed - privacy baseline
   * rules 4 and 5) but counts everyone. Current people first; keyset cursor,
   * no OFFSET.
   */
  async peopleOf(kind: PageKind, slug: string, opts: { cursor?: string; limit?: number }) {
    const page = await this.findPage(kind, slug);
    const take = Math.min(Math.max(opts.limit ?? PEOPLE_DEFAULT, 1), PEOPLE_MAX);
    const after = opts.cursor ? decodePeopleCursor(opts.cursor) : null;

    const [stats, rows] = await Promise.all([
      this.prisma.accountStats.findUnique({
        where: { accountType_accountId: { accountType: kind, accountId: page.id } },
        select: { peopleCurrent: true, peoplePast: true },
      }),
      this.prisma.orgAffiliation.findMany({
        where: {
          accountType: kind,
          accountId: page.id,
          ...LISTABLE(),
          ...(after ? keysetAfter(after) : {}),
        },
        orderBy: [{ current: 'desc' }, { updatedAt: 'desc' }, { userId: 'desc' }],
        take: take + 1,
        include: { user: { select: { fullName: true, username: true, avatarUrl: true, accountState: true, verificationBadge: true } } },
      }),
    ]);

    const visible = rows.slice(0, take);
    return {
      page: { kind, id: page.id, slug: page.slug, name: page.name },
      counts: { current: stats?.peopleCurrent ?? 0, past: stats?.peoplePast ?? 0 },
      people: visible.filter((row) => row.user.accountState === 'active').map(toPerson),
      nextCursor: rows.length > take ? encodePeopleCursor(visible[visible.length - 1]) : null,
    };
  }

  /* ------------------------------------------------------------ admin */

  /**
   * The admin's list of people linked to their page, newest first. The same
   * rule as the public tab: private profiles and under-18 / unknown-age people
   * are counted, never shown - not even to the page admin (privacy baseline
   * rules 4 and 5).
   */
  async adminList(userId: string, opts: { cursor?: string; limit?: number }) {
    const page = await this.adminPage(userId);
    const take = Math.min(Math.max(opts.limit ?? PEOPLE_DEFAULT, 1), PEOPLE_MAX);
    const after = opts.cursor ? decodeAdminCursor(opts.cursor) : null;

    const [stats, rows] = await Promise.all([
      this.prisma.accountStats.findUnique({
        where: { accountType_accountId: { accountType: page.kind, accountId: page.id } },
        select: { peopleCurrent: true, peoplePast: true },
      }),
      this.prisma.orgAffiliation.findMany({
        where: {
          accountType: page.kind,
          accountId: page.id,
          ...LISTABLE(),
          ...(after
            ? {
                OR: [
                  { updatedAt: { lt: after.updatedAt } },
                  { updatedAt: after.updatedAt, userId: { lt: after.userId } },
                ],
              }
            : {}),
        },
        orderBy: [{ updatedAt: 'desc' }, { userId: 'desc' }],
        take: take + 1,
        include: { user: { select: { fullName: true, username: true, avatarUrl: true, accountState: true, verificationBadge: true } } },
      }),
    ]);
    const visible = rows.slice(0, take);
    return {
      page: { kind: page.kind, id: page.id },
      counts: { current: stats?.peopleCurrent ?? 0, past: stats?.peoplePast ?? 0 },
      people: visible.map((row) => ({ ...toPerson(row), linkedAt: row.createdAt })),
      nextCursor:
        rows.length > take
          ? Buffer.from(`${visible[visible.length - 1].updatedAt.getTime()}|${visible[visible.length - 1].userId}`, 'utf8').toString('base64url')
          : null,
    };
  }

  /**
   * The admin removes a person's claim: the link goes, the person's profile
   * entries for this page become plain text, and the person cannot re-link
   * the page. Audited. Idempotent for an already-removed person (404).
   */
  async adminRemove(adminId: string, personId: string, context: { ipAddress?: string; userAgent?: string } = {}) {
    const page = await this.adminPage(adminId);
    const where = { accountType: page.kind, accountId: page.id, userId: personId };

    await this.prisma.$transaction(async (tx) => {
      const row = await tx.orgAffiliation.findFirst({
        // Only someone the admin can see can be removed.
        where: { ...where, ...LISTABLE() },
        select: { relation: true },
      });
      if (!row) throw new NotFoundException(AFFILIATION_MESSAGES.PERSON_NOT_FOUND);

      await tx.affiliationRemoval.upsert({
        where: { accountType_accountId_userId: where },
        create: { ...where, removedBy: adminId },
        update: { removedBy: adminId, removedAt: new Date() },
      });
      if (page.kind === 'organization') {
        await tx.userEmployment.updateMany({ where: { userId: personId, organizationId: page.id }, data: { organizationId: null } });
      } else {
        await tx.userEmployment.updateMany({ where: { userId: personId, institutionId: page.id }, data: { institutionId: null } });
        await tx.userEducation.updateMany({ where: { userId: personId, institutionId: page.id }, data: { institutionId: null } });
      }
      await tx.orgAffiliation.delete({ where: { accountType_accountId_userId: where } });
      await this.audit.logAction(
        {
          actorId: adminId,
          actorType: 'user',
          action: 'affiliation_remove',
          entityType: page.kind,
          entityId: page.id,
          // Ids only: no names or titles in the log (privacy baseline rule 8).
          oldValue: { userId: personId, relation: row.relation },
          ...context,
        },
        tx,
      );
    });
    return { removed: true };
  }

  /* ------------------------------------------------------------ helpers */

  private async findPage(kind: PageKind, slug: string): Promise<{ id: string; slug: string | null; name: string }> {
    if (kind === 'organization') {
      const org = await this.prisma.organization.findFirst({
        where: { slug, status: 'approved', deletedAt: null },
        select: { id: true, slug: true, legalName: true },
      });
      if (!org) throw new NotFoundException(AFFILIATION_MESSAGES.PAGE_NOT_FOUND);
      return { id: org.id, slug: org.slug, name: org.legalName };
    }
    const inst = await this.prisma.institution.findFirst({
      where: { slug, status: 'approved', deletedAt: null },
      select: { institutionId: true, slug: true, name: true },
    });
    if (!inst) throw new NotFoundException(AFFILIATION_MESSAGES.PAGE_NOT_FOUND);
    return { id: inst.institutionId, slug: inst.slug, name: inst.name };
  }

  /** The page the signed-in admin runs. One admin per page today. */
  private async adminPage(userId: string): Promise<{ kind: PageKind; id: string }> {
    const org = await this.prisma.orgMember.findFirst({
      where: { userId, role: 'admin', status: 'active' },
      select: { orgId: true },
    });
    if (org) return { kind: 'organization', id: org.orgId };
    const inst = await this.prisma.institutionMember.findFirst({
      where: { userId, role: 'admin', status: 'active' },
      select: { institutionId: true },
    });
    if (inst) return { kind: 'institution', id: inst.institutionId };
    throw new ForbiddenException(AFFILIATION_MESSAGES.NOT_ADMIN);
  }
}

/** Rows that may be shown to anyone: a public profile of a known adult. */
function LISTABLE(): Prisma.OrgAffiliationWhereInput {
  return { isPublic: true, listableFrom: { not: null, lte: istToday() } };
}

/** Rows strictly after the cursor in (current DESC, updated_at DESC, user_id DESC). */
function keysetAfter(after: { current: boolean; updatedAt: Date; userId: string }): Prisma.OrgAffiliationWhereInput {
  return {
    OR: [
      // current DESC: after a current row come past rows.
      ...(after.current ? [{ current: false }] : []),
      { current: after.current, updatedAt: { lt: after.updatedAt } },
      { current: after.current, updatedAt: after.updatedAt, userId: { lt: after.userId } },
    ],
  };
}

function decodeAdminCursor(raw: string): { updatedAt: Date; userId: string } {
  const [ms, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  if (!/^\d{1,15}$/.test(ms ?? '') || !UUID.test(id ?? '')) {
    throw new BadRequestException(AFFILIATION_MESSAGES.BAD_CURSOR);
  }
  return { updatedAt: new Date(Number(ms)), userId: id };
}

function toPerson(row: {
  userId: string;
  relation: string;
  title: string | null;
  current: boolean;
  startYear: number | null;
  endYear: number | null;
  user: { fullName: string; username: string | null; avatarUrl: string | null; verificationBadge: boolean };
}): PersonOnPage {
  return {
    userId: row.userId,
    fullName: row.user.fullName,
    username: row.user.username ?? '',
    avatarUrl: row.user.avatarUrl,
    verified: row.user.verificationBadge,
    relation: row.relation as 'employee' | 'student',
    title: row.title,
    current: row.current,
    startYear: row.startYear,
    endYear: row.endYear,
  };
}
