import { Injectable, NotFoundException } from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { RelationshipsService } from '../../relationship-service/relationships/relationships.service';
import { profileView } from './profile-access';

interface Shares {
  college: boolean;
  school: boolean;
  work: boolean;
}

const asList = (value: unknown, max: number): unknown[] => (Array.isArray(value) ? value.slice(0, max) : []);

type ProfileField =
  | 'bio'
  | 'location'
  | 'linkedin'
  | 'portfolio'
  | 'skills'
  | 'languages'
  | 'certifications';

const PROFILE_FIELDS: readonly ProfileField[] = [
  'bio', 'location', 'linkedin', 'portfolio', 'skills', 'languages', 'certifications',
];

interface LegacyFieldEntry {
  value: unknown;
  reason: 'legacy' | 'earlier_resume';
  importId?: string | null;
}

type LegacyReview = Record<string, LegacyFieldEntry>;

function asLegacyReview(value: unknown): LegacyReview {
  const out: LegacyReview = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [field, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!PROFILE_FIELDS.some((allowed) => FIELD_FOR[allowed] === field)) continue;
    const record = entry as { value?: unknown; reason?: unknown; importId?: unknown } | null;
    out[field] = {
      value: record && typeof record === 'object' && 'value' in record ? record.value : entry,
      reason: record?.reason === 'earlier_resume' ? 'earlier_resume' : 'legacy',
      importId: typeof record?.importId === 'string' ? record.importId : null,
    };
  }
  return out;
}

const FIELD_FOR: Record<ProfileField, string> = {
  bio: 'bio',
  location: 'location',
  linkedin: 'linkedin',
  portfolio: 'portfolio',
  skills: 'skills',
  languages: 'languages',
  certifications: 'certifications',
};

function asFieldSources(value: unknown): Partial<Record<ProfileField, string>> {
  const out: Partial<Record<ProfileField, string>> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const field of PROFILE_FIELDS) {
    const id = (value as Record<string, unknown>)[field];
    if (typeof id === 'string' && id) out[field] = id;
  }
  return out;
}

const hiddenField = (
  field: ProfileField,
  legacy: LegacyReview,
  sources: Partial<Record<ProfileField, string>>,
  importId: string | null,
) => {
  if (sources[field] === importId) return false;
  return Boolean(legacy[FIELD_FOR[field]]) || Boolean(sources[field] && sources[field] !== importId);
};

const activeRowWhere = (importId: string | null) => ({
  reviewState: 'active',
  OR: [
    { source: 'manual' },
    ...(importId ? [{ source: 'resume', resumeImportId: importId }] : []),
  ],
});

/**
 * Another person's profile page (Sprint 6). Never returns email, phone or date
 * of birth. A blocked pair (either way) reads as "not found", so a block is
 * not revealed. Whether the whole profile or just a card comes back is decided
 * by profileView().
 */
@Injectable()
export class PeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly relationships: RelationshipsService,
  ) {}

  async profile(viewerId: string, username: string) {
    const user = await this.prisma.user.findFirst({
      where: { username: username.toLowerCase(), deletedAt: null, accountType: 'individual', accountState: 'active' },
      select: {
        id: true, username: true, fullName: true, avatarUrl: true, coverUrl: true,
        bio: true, location: true, accountRole: true, verificationBadge: true,
        skills: true, languages: true, certifications: true, socialLinks: true,
        portfolioUrl: true, visibility: true, visibilityAudience: true, visibilityPeople: true,
        resumeFieldSources: true, legacyReview: true,
      },
    });
    if (!user) throw new NotFoundException('Person not found');

    const [viewerImport, targetImport] = await Promise.all([
      this.prisma.resumeImport.findFirst({
        where: { userId: viewerId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true },
      }),
      this.prisma.resumeImport.findFirst({
        where: { userId: user.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true },
      }),
    ]);
    const viewerImportId = viewerImport?.id ?? null;
    const targetImportId = targetImport?.id ?? null;
    const active = activeRowWhere(targetImportId);
    const [educations, employment] = await Promise.all([
      this.prisma.userEducation.findMany({
        where: { userId: user.id, ...active },
        orderBy: [{ endYear: 'desc' }, { startYear: 'desc' }],
        take: 10,
        select: {
          institutionName: true, qualificationLevel: true, degreeField: true,
          startYear: true, endYear: true, verifiedAt: true,
        },
      }),
      this.prisma.userEmployment.findMany({
        where: { userId: user.id, ...active },
        orderBy: [{ endYear: 'desc' }, { startYear: 'desc' }],
        take: 10,
        select: {
          organisationName: true, title: true,
          startYear: true, endYear: true, verifiedAt: true,
        },
      }),
    ]);

    const isSelf = user.id === viewerId;
    const relationship = await this.relationships.status(viewerId, user.id);
    // They blocked you: status() reads "none" by design, so look at the row itself.
    if (!isSelf && (await this.blockedEitherWay(viewerId, user.id)) && relationship.state !== 'blocked') {
      throw new NotFoundException('Person not found');
    }

    const card = {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl,
      isSelf,
      relationship,
    };
    if (!isSelf && relationship.state === 'blocked') return { ...card, view: 'card' as const };
    // The one line under the name: latest job title and organisation, as the
    // profile panel shows it. Part of the card, so a private profile shows it too.
    const latest = employment[0];
    const headline = latest ? [latest.title, latest.organisationName].filter(Boolean).join(' · ') || null : null;

    let view: 'full' | 'card' = 'full';
    if (!isSelf) {
      const viewer = await this.prisma.user.findUnique({ where: { id: viewerId }, select: { username: true } });
      const shares = await this.sharedGroups(viewerId, user.id, viewerImportId, targetImportId);
      view = profileView(
        {
          visibility: user.visibility,
          visibilityAudience: user.visibilityAudience,
          visibilityPeople: user.visibilityPeople,
        },
        {
          username: viewer?.username ?? '',
          sharesCollege: shares.college,
          sharesSchool: shares.school,
          sharesWork: shares.work,
          connected: relationship.state === 'connected',
        },
      );
    }
    if (view === 'card') return { ...card, headline, view };

    const links = (user.socialLinks ?? {}) as Record<string, unknown>;
    const legacy = asLegacyReview(user.legacyReview);
    const sources = asFieldSources(user.resumeFieldSources);
    const visible = <T>(field: ProfileField, value: T, empty: T): T =>
      hiddenField(field, legacy, sources, targetImportId) ? empty : value;
    return {
      ...card,
      headline,
      view,
      coverUrl: user.coverUrl,
      location: visible('location', user.location, null),
      bio: visible('bio', user.bio, null),
      personas: user.accountRole,
      verified: user.verificationBadge,
      skills: visible('skills', user.skills.slice(0, 30), [] as string[]),
      languages: visible('languages', asList(user.languages, 15), [] as unknown[]),
      certifications: visible('certifications', asList(user.certifications, 10), [] as unknown[]),
      linkedin: visible(
        'linkedin',
        typeof links.linkedin === 'string' ? links.linkedin : null,
        null as string | null,
      ),
      portfolio: visible('portfolio', user.portfolioUrl, null as string | null),
      education: educations.map((e) => ({
        institution: e.institutionName,
        level: e.qualificationLevel,
        degree: e.degreeField,
        startYear: e.startYear,
        endYear: e.endYear,
        verified: e.verifiedAt !== null,
      })),
      experience: employment.map((e) => ({
        organisation: e.organisationName,
        title: e.title,
        startYear: e.startYear,
        endYear: e.endYear,
        verified: e.verifiedAt !== null,
      })),
    };
  }

  /**
   * Real people for the feed's discovery cards. Ranked on the platform's own
   * profile state — verified badge, completed bio/skills/location and a named
   * role — never on placeholder data.
   */
  async discover(role: string) {
    const wanted = role.trim().toLowerCase();
    if (!['mentor', 'freelancer', 'investor'].includes(wanted)) return [];

    const rows = await this.prisma.user.findMany({
      where: { accountState: 'active', deletedAt: null, accountType: 'individual' },
      orderBy: { updatedAt: 'desc' },
      take: 500,
      select: {
        id: true,
        fullName: true,
        username: true,
        avatarUrl: true,
        location: true,
        bio: true,
        accountRole: true,
        skills: true,
        verificationBadge: true,
        employment: {
          select: { organisationName: true, title: true, endYear: true },
          take: 1,
        },
      },
    });

    return rows
      .filter((row) => row.accountRole.some((r) => r.trim().toLowerCase() === wanted))
      .map((row) => {
        const job = row.employment[0];
        const headline = job
          ? [job.title, job.organisationName].filter(Boolean).join(' · ')
          : null;
        const score =
          (row.verificationBadge ? 3 : 0) +
          (row.bio?.trim() ? 2 : 0) +
          (row.skills.length > 0 ? 2 : 0) +
          (row.location?.trim() ? 1 : 0) +
          (row.avatarUrl ? 1 : 0) +
          (headline ? 1 : 0);
        return {
          id: row.id,
          name: row.fullName,
          username: row.username,
          avatarUrl: row.avatarUrl,
          headline,
          location: row.location,
          bio: row.bio,
          skills: row.skills.slice(0, 3),
          verified: row.verificationBadge,
          score,
        };
      })
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .slice(0, 4)
      .map(({ score: _score, ...person }) => person);
  }

  private async blockedEitherWay(a: string, b: string): Promise<boolean> {
    const row = await this.prisma.userConnection.findFirst({
      where: {
        status: 'blocked',
        OR: [
          { requesterId: a, addresseeId: b },
          { requesterId: b, addresseeId: a },
        ],
      },
      select: { id: true },
    });
    return row !== null;
  }

  /** Whether two people studied at the same college or school, or worked at the same organisation. */
  private async sharedGroups(
    viewerId: string,
    otherId: string,
    viewerImportId: string | null,
    otherImportId: string | null,
  ): Promise<Shares> {
    const viewerActive = (alias: string) => Prisma.sql`${Prisma.raw(alias)}.review_state = 'active' AND (${Prisma.raw(alias)}.source = 'manual' OR (${Prisma.raw(alias)}.source = 'resume' AND ${Prisma.raw(alias)}.resume_import_id = ${viewerImportId}::uuid))`;
    const otherActive = (alias: string) => Prisma.sql`${Prisma.raw(alias)}.review_state = 'active' AND (${Prisma.raw(alias)}.source = 'manual' OR (${Prisma.raw(alias)}.source = 'resume' AND ${Prisma.raw(alias)}.resume_import_id = ${otherImportId}::uuid))`;
    const [row] = await this.prisma.$queryRaw<{ college: boolean; school: boolean; work: boolean }[]>(Prisma.sql`
      SELECT
        EXISTS (SELECT 1 FROM user_education a JOIN user_education b ON a.institution_id = b.institution_id
                 WHERE a.user_id = ${viewerId}::uuid AND b.user_id = ${otherId}::uuid
                   AND a.institution_id IS NOT NULL
                   AND ${viewerActive('a')} AND ${otherActive('b')}
                   AND a.qualification_level NOT IN ('school', 'higher_secondary')
                   AND b.qualification_level NOT IN ('school', 'higher_secondary')) AS college,
        EXISTS (SELECT 1 FROM user_education a JOIN user_education b ON a.institution_id = b.institution_id
                 WHERE a.user_id = ${viewerId}::uuid AND b.user_id = ${otherId}::uuid
                   AND a.institution_id IS NOT NULL
                   AND ${viewerActive('a')} AND ${otherActive('b')}
                   AND a.qualification_level IN ('school', 'higher_secondary')
                   AND b.qualification_level IN ('school', 'higher_secondary')) AS school,
        EXISTS (SELECT 1 FROM user_employment a JOIN user_employment b ON a.organization_id = b.organization_id
                 WHERE a.user_id = ${viewerId}::uuid AND b.user_id = ${otherId}::uuid
                   AND a.organization_id IS NOT NULL
                   AND ${viewerActive('a')} AND ${otherActive('b')}) AS work
    `);
    return row ?? { college: false, school: false, work: false };
  }
}
