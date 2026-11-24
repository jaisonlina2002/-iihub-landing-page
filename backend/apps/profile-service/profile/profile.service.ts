import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
} from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { assertCanChangeDateOfBirth, formatDateOfBirth, parseDateOfBirth } from '../../../libs/common/age';
import type { ProfileStep1Dto } from './dto/profile-step-1.dto';
import type { ProfileStep2Dto } from './dto/profile-step-2.dto';
import type { ProfilePrivacyDto } from './dto/profile-privacy.dto';
import type { ProfileStep3Dto } from './dto/profile-step-3.dto';
import { PROFILE_LIMITS, PROFILE_MESSAGES } from './profile.constants';
import { AffiliationsService } from '../../organization-service/affiliations/affiliations.service';
import { MediaAssetsService } from '../../media-service/media-store/media-assets.service';
import { EventOutboxService } from '../../../libs/events/event-outbox.service';
import { SUBJECT_USER } from '../../../libs/contracts/events';
import { AuditService } from '../../../libs/audit/audit.service';
import type { ParsedResume } from './resume/resume-parser';
import { profileOnlyParsed, RESUME_PARSER_VERSION, type ResumeImportMeta } from './resume/resume-import';
import {
  emptyResumeSyncSummary,
  planResumeSync,
  REVIEW_ITEM_CAP,
  type ProfileCertification,
  type ProfileField,
  type ResumeSyncSummary,
} from './resume/resume-profile-sync';
import {
  RESUME_REVIEW_FIELDS,
  type ProfileResumeReviewDto,
  type ResumeReviewField,
} from './dto/profile-resume-review.dto';

interface LegacyFieldEntry {
  value: unknown;
  reason: 'legacy' | 'earlier_resume';
  importId?: string | null;
}

type LegacyReview = Record<string, LegacyFieldEntry>;

interface SetupRow {
  username: string;
  usernameChangedAt: Date | null;
  location: string | null;
  dateOfBirth: Date | null;
  bio: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  accountRole: string[];
  skills: string[];
  languages: unknown;
  certifications: unknown;
  socialLinks: unknown;
  portfolioUrl: string | null;
  resumeFieldSources: unknown;
  legacyReview: unknown;
  educations: {
    id: string;
    source: string;
    resumeImportId: string | null;
    reviewState: string;
    institutionName: string;
    institutionId: string | null;
    institution: { slug: string | null; name: string } | null;
    qualificationLevel: string;
    degreeField: string | null;
    startYear: number | null;
    startMonth: number | null;
    endYear: number | null;
    endMonth: number | null;
    grade: string | null;
  }[];
  employment: {
    id: string;
    source: string;
    resumeImportId: string | null;
    reviewState: string;
    organisationName: string;
    organizationId: string | null;
    institutionId: string | null;
    organization: { slug: string | null; legalName: string } | null;
    institution: { slug: string | null; name: string } | null;
    projects: unknown;
    title: string;
    startYear: number | null;
    startMonth: number | null;
    endYear: number | null;
    endMonth: number | null;
  }[];
}

const FIELD_FOR_REVIEW: Record<ResumeReviewField, ProfileField> = {
  about: 'bio',
  location: 'location',
  linkedin: 'linkedin',
  portfolio: 'portfolio',
  skills: 'skills',
  languages: 'languages',
  certifications: 'certifications',
};

const REVIEW_FIELD_FOR: Partial<Record<ProfileField, ResumeReviewField>> = {
  bio: 'about',
  location: 'location',
  linkedin: 'linkedin',
  portfolio: 'portfolio',
  skills: 'skills',
  languages: 'languages',
  certifications: 'certifications',
};

const REVIEW_LABELS: Record<ResumeReviewField, string> = {
  about: 'About',
  location: 'Location',
  linkedin: 'LinkedIn',
  portfolio: 'Portfolio',
  skills: 'Skills',
  languages: 'Languages',
  certifications: 'Certifications',
};

function asLegacyReview(value: unknown): LegacyReview {
  const out: LegacyReview = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [field, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!RESUME_REVIEW_FIELDS.some((allowed) => FIELD_FOR_REVIEW[allowed] === field)) continue;
    const record = entry as { value?: unknown; reason?: unknown; importId?: unknown } | null;
    out[field] = {
      value: record && typeof record === 'object' && 'value' in record ? record.value : entry,
      reason: record?.reason === 'earlier_resume' ? 'earlier_resume' : 'legacy',
      importId: typeof record?.importId === 'string' ? record.importId : null,
    };
  }
  return out;
}

const activeRowWhere = (importId: string | null) => ({
  reviewState: 'active',
  OR: [
    { source: 'manual' },
    ...(importId ? [{ source: 'resume', resumeImportId: importId }] : []),
  ],
});

const setupSelect = (importId: string | null) => ({
  username: true,
  usernameChangedAt: true,
  location: true,
  dateOfBirth: true,
  bio: true,
  avatarUrl: true,
  coverUrl: true,
  accountRole: true,
  skills: true,
  languages: true,
  certifications: true,
  socialLinks: true,
  portfolioUrl: true,
  resumeFieldSources: true,
  legacyReview: true,
  educations: {
    where: activeRowWhere(importId),
    orderBy: { startYear: 'asc' as const },
    select: {
      id: true,
      source: true,
      resumeImportId: true,
      reviewState: true,
      institutionName: true,
      institutionId: true,
      institution: { select: { slug: true, name: true } },
      qualificationLevel: true,
      degreeField: true,
      startYear: true,
      startMonth: true,
      endYear: true,
      endMonth: true,
      grade: true,
    },
  },
  employment: {
    where: activeRowWhere(importId),
    orderBy: { startYear: 'asc' as const },
    select: {
      id: true,
      source: true,
      resumeImportId: true,
      reviewState: true,
      organisationName: true,
      organizationId: true,
      institutionId: true,
      organization: { select: { slug: true, legalName: true } },
      institution: { select: { slug: true, name: true } },
      projects: true,
      title: true,
      startYear: true,
      startMonth: true,
      endYear: true,
      endMonth: true,
    },
  },
});

const PROFILE_FIELDS: readonly ProfileField[] = [
  'bio', 'location', 'linkedin', 'portfolio', 'skills', 'languages', 'certifications',
];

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
    return Boolean(legacy[field]) || Boolean(sources[field] && sources[field] !== importId);
  };

function displayField<T>(
  field: ProfileField,
  value: T,
  empty: T,
  legacy: LegacyReview,
  sources: Partial<Record<ProfileField, string>>,
  importId: string | null,
): T {
  return hiddenField(field, legacy, sources, importId) ? empty : value;
}

function nextHasValue(field: ProfileField, next: ParsedResume): boolean {
  if (field === 'bio') return Boolean(next.about?.trim());
  if (field === 'location') return Boolean(next.location?.trim());
  if (field === 'linkedin') return Boolean(next.linkedin?.trim());
  if (field === 'portfolio') return Boolean(next.portfolio?.trim());
  if (field === 'skills') return (next.skills ?? []).length > 0;
  if (field === 'languages') return (next.languages ?? []).length > 0;
  return (next.certifications ?? []).length > 0;
}

function legacyFieldsFor(
  values: Record<ProfileField, unknown>,
  next: ParsedResume,
  sources: Partial<Record<ProfileField, string>>,
  importId: string | null,
): ProfileField[] {
  return PROFILE_FIELDS.filter((field) => {
    const value = values[field];
    const hasValue = typeof value === 'string' ? Boolean(value.trim()) : Array.isArray(value) && value.length > 0;
    if (!hasValue || sources[field] === importId) return false;
    if (!nextHasValue(field, next)) return field === 'languages' || field === 'certifications';
    return true;
  });
}

interface ReviewRowValues {
  bio: string | null;
  location: string | null;
  skills: string[];
  languages: unknown;
  certifications: unknown;
  socialLinks: unknown;
  portfolioUrl: string | null;
}

function reviewValue(field: ProfileField, row: ReviewRowValues): unknown {
  if (field === 'bio') return row.bio;
  if (field === 'location') return row.location;
  if (field === 'linkedin') return socialLinksLinkedin(row.socialLinks);
  if (field === 'portfolio') return row.portfolioUrl;
  if (field === 'skills') return row.skills;
  if (field === 'languages') return asLanguageList(row.languages);
  return asCertificationList(row.certifications);
}

function reviewSkipped(applied: unknown): Array<{
  kind: string;
  values: unknown[];
  total: number;
  truncated: boolean;
}> {
  if (!applied || typeof applied !== 'object' || Array.isArray(applied)) return [];
  const record = applied as Record<string, unknown>;
  const items = record.skippedItems && typeof record.skippedItems === 'object' && !Array.isArray(record.skippedItems)
    ? record.skippedItems as Record<string, unknown>
    : {};
  const counts = record.skipped && typeof record.skipped === 'object' && !Array.isArray(record.skipped)
    ? record.skipped as Record<string, unknown>
    : {};
  const flags = record.skippedTruncated && typeof record.skippedTruncated === 'object' && !Array.isArray(record.skippedTruncated)
    ? record.skippedTruncated as Record<string, unknown>
    : {};
  return ['skills', 'education', 'experience', 'certifications'].flatMap((kind) => {
    const raw = items[kind];
    const values = Array.isArray(raw) ? raw.slice(0, REVIEW_ITEM_CAP) : [];
    const total = typeof counts[kind] === 'number' ? counts[kind] as number : values.length;
    const truncated = flags[kind] === true || total > values.length;
    return total > 0 || values.length > 0 ? [{ kind, values, total, truncated }] : [];
  });
}

const socialLinksLinkedin = (socialLinks: unknown): string | null => {
  if (
    socialLinks &&
    typeof socialLinks === 'object' &&
    !Array.isArray(socialLinks)
  ) {
    const linkedin = (socialLinks as { linkedin?: unknown }).linkedin;
    if (typeof linkedin === 'string' && linkedin) return linkedin;
  }
  return null;
};

const resumeEntryKey = (...parts: (string | number | null | undefined)[]) =>
  parts.map((part) => String(part ?? '').trim().toLowerCase().replace(/\s+/g, ' ')).join('|');

const asLanguageList = (
  languages: unknown,
): { name: string; level: string }[] => {
  if (!Array.isArray(languages)) return [];
  return languages.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const record = entry as {
      language?: unknown;
      name?: unknown;
      level?: unknown;
    };
    const name =
      typeof record.language === 'string'
        ? record.language
        : typeof record.name === 'string'
          ? record.name
          : '';
    const level = typeof record.level === 'string' ? record.level : '';
    return name && level ? [{ name, level }] : [];
  });
};

export interface CertificationView {
  name: string;
  issuer: string;
  year: number | null;
  credentialUrl: string | null;
}

/**
 * The saved certifications as the screens use them. Stored as
 * [{ name, issuer, year, credential_url }]; anything that is not a well-formed
 * row is left out rather than guessed at. Only web links are passed on.
 */
export const asCertificationList = (
  certifications: unknown,
): CertificationView[] => {
  if (!Array.isArray(certifications)) return [];
  return certifications.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const r = entry as {
      name?: unknown;
      issuer?: unknown;
      year?: unknown;
      credential_url?: unknown;
    };
    const name = typeof r.name === 'string' ? r.name.trim() : '';
    const issuer = typeof r.issuer === 'string' ? r.issuer.trim() : '';
    if (!name || !issuer) return [];
    const year =
      typeof r.year === 'number' && Number.isInteger(r.year) ? r.year : null;
    const url =
      typeof r.credential_url === 'string' &&
      /^https?:\/\//i.test(r.credential_url)
        ? r.credential_url
        : null;
    return [{ name, issuer, year, credentialUrl: url }];
  });
};

const toStoredLanguageList = (value: unknown) =>
  asLanguageList(value).map(({ name, level }) => ({ language: name, level }));

const toStoredCertificationList = (value: unknown) =>
  asCertificationList(value).map(({ name, issuer, year, credentialUrl }) => ({
    name, issuer, year, credential_url: credentialUrl,
  }));

/** Coerces the JSONB projects column into the API shape, dropping junk rows. */
function asProjectList(value: unknown): Array<Record<string, string>> {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (project): project is Record<string, unknown> =>
        typeof project === 'object' &&
        project !== null &&
        typeof project.projectName === 'string',
    )
    .map((project) => ({
      projectName: String(project.projectName),
      projectRole:
        typeof project.projectRole === 'string' ? project.projectRole : '',
      techStack: typeof project.techStack === 'string' ? project.techStack : '',
      projectDescription:
        typeof project.projectDescription === 'string'
          ? project.projectDescription
          : '',
      projectUrl:
        typeof project.projectUrl === 'string' ? project.projectUrl : '',
      githubUrl: typeof project.githubUrl === 'string' ? project.githubUrl : '',
    }));
}

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly affiliations: AffiliationsService,
    // Optional only so older unit tests can build the service without it;
    // ProfileModule always provides it.
    @Optional() private readonly media?: MediaAssetsService,
    @Optional() private readonly events?: EventOutboxService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async applyResume(
    userId: string,
    next: ParsedResume,
    previous: ParsedResume | null,
    importMeta: ResumeImportMeta,
  ): Promise<{ profile: Awaited<ReturnType<ProfileService['getSetup']>>; applied: ResumeSyncSummary }> {
    await this.assertOwnAccount(userId);
    const applied = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT user_id FROM users WHERE user_id = ${userId}::uuid FOR UPDATE`;
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
          bio: true,
          location: true,
          socialLinks: true,
          portfolioUrl: true,
          skills: true,
          languages: true,
          certifications: true,
          resumeFieldSources: true,
          legacyReview: true,
        },
      });
      if (!user) throw new HttpException('Account not found', HttpStatus.NOT_FOUND);

      const importRow = await tx.resumeImport.upsert({
        where: { userId_checksum: { userId, checksum: importMeta.checksum } },
        create: {
          userId,
          checksum: importMeta.checksum,
          fileName: importMeta.fileName,
          fileKind: importMeta.fileKind,
          extractor: importMeta.extractor,
          reader: importMeta.reader,
          parserVersion: RESUME_PARSER_VERSION,
          textLength: importMeta.textLength,
          parsed: profileOnlyParsed(next) as unknown as Prisma.InputJsonValue,
          evidence: (importMeta.evidence ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          applied: {},
        },
        update: {
          fileName: importMeta.fileName,
          fileKind: importMeta.fileKind,
          extractor: importMeta.extractor,
          reader: importMeta.reader,
          parserVersion: RESUME_PARSER_VERSION,
          textLength: importMeta.textLength,
          parsed: profileOnlyParsed(next) as unknown as Prisma.InputJsonValue,
          evidence: (importMeta.evidence ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        },
        select: { id: true, applied: true },
      });
      const importId = importRow.id;
      const prior = importRow.applied && typeof importRow.applied === 'object' && !Array.isArray(importRow.applied)
        ? importRow.applied as Record<string, unknown>
        : null;
      if (prior?.appliedAt && prior.importId === importId) {
        return emptyResumeSyncSummary();
      }

      const educationFields = {
        id: true, source: true, resumeImportId: true, reviewState: true,
        institutionName: true, qualificationLevel: true, degreeField: true,
        startYear: true, startMonth: true, endYear: true, endMonth: true, grade: true,
      } as const;
      const experienceFields = {
        id: true, source: true, resumeImportId: true, reviewState: true,
        organisationName: true, title: true,
        startYear: true, startMonth: true, endYear: true, endMonth: true,
      } as const;
      const [activeEducation, hiddenEducation, activeExperience, hiddenExperience] = await Promise.all([
        tx.userEducation.findMany({
          where: activeRowWhere(importId),
          take: PROFILE_LIMITS.EDUCATION_ENTRIES_MAX + 10,
          orderBy: { id: 'asc' },
          select: educationFields,
        }),
        tx.userEducation.findMany({
          where: { userId, reviewState: 'review' },
          take: REVIEW_ITEM_CAP * 2,
          orderBy: { id: 'asc' },
          select: educationFields,
        }),
        tx.userEmployment.findMany({
          where: activeRowWhere(importId),
          take: PROFILE_LIMITS.EXPERIENCE_ENTRIES_MAX + 10,
          orderBy: { id: 'asc' },
          select: experienceFields,
        }),
        tx.userEmployment.findMany({
          where: { userId, reviewState: 'review' },
          take: REVIEW_ITEM_CAP * 2,
          orderBy: { id: 'asc' },
          select: experienceFields,
        }),
      ]);
      const languages = Array.isArray(user.languages)
        ? (user.languages as { language?: unknown; name?: unknown; level?: unknown }[]).map((entry) => ({
            language: String(entry.language ?? entry.name ?? ''),
            level: String(entry.level ?? ''),
          })).filter((entry) => entry.language)
        : [];
      const certifications = Array.isArray(user.certifications)
        ? (user.certifications as Partial<ProfileCertification>[]).map((entry) => ({
            name: String(entry.name ?? ''),
            issuer: String(entry.issuer ?? ''),
            year: typeof entry.year === 'number' ? entry.year : null,
            credential_url: typeof entry.credential_url === 'string' ? entry.credential_url : null,
          }))
        : [];
      const savedSources = asFieldSources(user.resumeFieldSources);
      const legacyReview = asLegacyReview(user.legacyReview);
      const values: Record<ProfileField, unknown> = {
        bio: user.bio,
        location: user.location,
        linkedin: socialLinksLinkedin(user.socialLinks),
        portfolio: user.portfolioUrl,
        skills: user.skills,
        languages,
        certifications,
      };
      const legacyFields = [
        ...new Set([
          ...legacyFieldsFor(values, next, savedSources, importId),
          ...PROFILE_FIELDS.filter((field) => Boolean(legacyReview[field])),
        ]),
      ];
      const plan = planResumeSync(
        {
          bio: user.bio,
          location: user.location,
          linkedin: values.linkedin as string | null,
          portfolio: user.portfolioUrl,
          skills: user.skills,
          languages,
          certifications,
          education: [...activeEducation, ...hiddenEducation],
          experience: [...activeExperience, ...hiddenExperience],
          fieldSources: savedSources,
          legacyFields,
          importId,
        },
        next,
        previous,
      );

      const social =
        user.socialLinks && typeof user.socialLinks === 'object' && !Array.isArray(user.socialLinks)
          ? { ...(user.socialLinks as Record<string, unknown>) }
          : {};
      const data: Prisma.UserUpdateInput = {};
      if (plan.bio !== undefined) data.bio = plan.bio;
      if (plan.location !== undefined) data.location = plan.location;
      if (plan.linkedin !== undefined) social.linkedin = plan.linkedin;
      if (plan.clearFields.includes('linkedin')) social.linkedin = null;
      if (plan.linkedin !== undefined || plan.clearFields.includes('linkedin')) {
        data.socialLinks = social as Prisma.InputJsonValue;
      }
      if (plan.portfolio !== undefined) data.portfolioUrl = plan.portfolio;
      if (plan.skills !== undefined) data.skills = plan.skills;
      if (plan.languages !== undefined) data.languages = plan.languages as Prisma.InputJsonValue;
      if (plan.certifications !== undefined) data.certifications = plan.certifications as unknown as Prisma.InputJsonValue;
      if (plan.clearFields.includes('bio')) data.bio = null;
      if (plan.clearFields.includes('location')) data.location = null;
      if (plan.clearFields.includes('portfolio')) data.portfolioUrl = null;
      if (plan.clearFields.includes('skills')) data.skills = [];
      if (plan.clearFields.includes('languages')) data.languages = [] as unknown as Prisma.InputJsonValue;
      if (plan.clearFields.includes('certifications')) data.certifications = [] as unknown as Prisma.InputJsonValue;

      for (const record of plan.reviewedFields) {
        if (legacyReview[record.field]) continue;
        legacyReview[record.field] = {
          value: record.value,
          reason: record.reason,
          importId: record.importId ?? null,
        };
      }
      data.legacyReview = legacyReview as unknown as Prisma.InputJsonValue;

      const sources: Record<string, string> = { ...savedSources };
      for (const field of plan.releasedFields) delete sources[field];
      for (const field of plan.clearFields) delete sources[field];
      for (const field of plan.ownedFields) sources[field] = importId;
      data.resumeFieldSources = sources as Prisma.InputJsonValue;
      await tx.user.update({ where: { id: userId }, data });

      if (plan.education.remove.length) {
        await tx.userEducation.updateMany({
          where: { userId, id: { in: plan.education.remove } },
          data: { reviewState: 'review' },
        });
      }
      for (const { id, data: row, owner } of plan.education.update) {
        await tx.userEducation.updateMany({
          where: { id, userId },
          data: {
            ...row,
            ...(owner === 'resume'
              ? { source: 'resume', resumeImportId: importId, reviewState: 'active' }
              : {}),
            verifiedAt: null,
            verifiedEmailHash: null,
          },
        });
      }
      if (plan.education.adopt.length) {
        await tx.userEducation.updateMany({
          where: { userId, id: { in: plan.education.adopt } },
          data: { source: 'resume', resumeImportId: importId, reviewState: 'active' },
        });
      }
      if (plan.education.create.length) {
        await tx.userEducation.createMany({
          data: plan.education.create.map((row) => ({
            userId, ...row, source: 'resume', resumeImportId: importId, reviewState: 'active',
          })),
        });
      }
      await tx.userEducation.updateMany({
        where: {
          userId,
          source: 'resume',
          OR: [{ resumeImportId: null }, { resumeImportId: { not: importId } }],
        },
        data: { reviewState: 'review' },
      });

      if (plan.experience.remove.length) {
        await tx.userEmployment.updateMany({
          where: { userId, id: { in: plan.experience.remove } },
          data: { reviewState: 'review' },
        });
      }
      for (const { id, data: row, owner } of plan.experience.update) {
        await tx.userEmployment.updateMany({
          where: { id, userId },
          data: {
            ...row,
            ...(owner === 'resume'
              ? { source: 'resume', resumeImportId: importId, reviewState: 'active' }
              : {}),
            verifiedAt: null,
            verifiedEmailHash: null,
          },
        });
      }
      if (plan.experience.adopt.length) {
        await tx.userEmployment.updateMany({
          where: { userId, id: { in: plan.experience.adopt } },
          data: { source: 'resume', resumeImportId: importId, reviewState: 'active' },
        });
      }
      if (plan.experience.create.length) {
        await tx.userEmployment.createMany({
          data: plan.experience.create.map((row) => ({
            userId, ...row, source: 'resume', resumeImportId: importId, reviewState: 'active',
          })),
        });
      }
      await tx.userEmployment.updateMany({
        where: {
          userId,
          source: 'resume',
          OR: [{ resumeImportId: null }, { resumeImportId: { not: importId } }],
        },
        data: { reviewState: 'review' },
      });

      const entriesChanged =
        plan.education.remove.length + plan.education.update.length + plan.education.create.length +
        plan.education.adopt.length + plan.experience.remove.length + plan.experience.update.length +
        plan.experience.create.length + plan.experience.adopt.length > 0;
      if (entriesChanged) await this.affiliations.syncUser(tx, userId);
      await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, tx);
      await this.audit?.logAction(
        {
          actorId: userId,
          actorType: 'user',
          action: 'profile_resume_import',
          entityType: 'user',
          entityId: userId,
          newValue: { ...plan.summary },
        },
        tx,
      );
      await tx.resumeImport.update({
        where: { id: importId },
        data: {
          applied: {
            ...plan.summary,
            importId,
            appliedAt: new Date().toISOString(),
          } as unknown as Prisma.InputJsonValue,
        },
      });
      return plan.summary;
    });
    return { profile: await this.getSetup(userId), applied };
  }

  /** The whole setup state, so each step can save and reload. */
  async getSetup(userId: string) {
    const importId = await this.latestImportId(userId);
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: setupSelect(importId),
    });

    if (!row) {
      throw new HttpException(
        { statusCode: HttpStatus.NOT_FOUND, message: 'Account not found' },
        HttpStatus.NOT_FOUND,
      );
    }

    const typed = row as unknown as SetupRow;
    return this.presentSetup(
      typed,
      importId,
      asLegacyReview(typed.legacyReview),
      asFieldSources(typed.resumeFieldSources),
    );
  }

  private async latestImportId(
    userId: string,
    client: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<string | null> {
    const row = await client.resumeImport.findFirst({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    return row?.id ?? null;
  }

  async getResumeReview(userId: string) {
    await this.assertOwnAccount(userId);
    const importId = await this.latestImportId(userId);
    const [user, education, experience] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          bio: true, location: true, socialLinks: true, portfolioUrl: true,
          skills: true, languages: true, certifications: true,
          resumeFieldSources: true, legacyReview: true,
        },
      }),
      this.prisma.userEducation.findMany({
        where: { userId, reviewState: 'review' },
        orderBy: { id: 'asc' },
        take: REVIEW_ITEM_CAP + 1,
        select: {
          id: true, source: true, resumeImportId: true,
          institutionName: true, qualificationLevel: true, degreeField: true,
          startYear: true, startMonth: true, endYear: true, endMonth: true, grade: true,
        },
      }),
      this.prisma.userEmployment.findMany({
        where: { userId, reviewState: 'review' },
        orderBy: { id: 'asc' },
        take: REVIEW_ITEM_CAP + 1,
        select: {
          id: true, source: true, resumeImportId: true,
          organisationName: true, title: true,
          startYear: true, startMonth: true, endYear: true, endMonth: true,
        },
      }),
    ]);
    if (!user) throw new HttpException('Account not found', HttpStatus.NOT_FOUND);

    const legacy = asLegacyReview(user.legacyReview);
    const sources = asFieldSources(user.resumeFieldSources);
    const fields = PROFILE_FIELDS.filter((field) =>
      Boolean(legacy[field]) || hiddenField(field, legacy, sources, importId),
    ).map((field) => {
      const reviewField = REVIEW_FIELD_FOR[field]!;
      const entry = legacy[field];
      return {
        field: reviewField,
        label: REVIEW_LABELS[reviewField],
        value: entry ? entry.value : reviewValue(field, user),
        reason: entry?.reason ?? (sources[field] ? 'earlier_resume' : 'legacy'),
        importId: entry?.importId ?? sources[field] ?? null,
      };
    });
    const applied = await this.prisma.resumeImport.findFirst({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { applied: true },
    });

    return {
      education: education.slice(0, REVIEW_ITEM_CAP).map((entry) => ({
        id: entry.id,
        institution: entry.institutionName,
        level: entry.qualificationLevel,
        degree: entry.degreeField,
        startYear: entry.startYear,
        startMonth: entry.startMonth,
        endYear: entry.endYear,
        endMonth: entry.endMonth,
        grade: entry.grade,
        source: entry.source,
        resumeImportId: entry.resumeImportId,
      })),
      experience: experience.slice(0, REVIEW_ITEM_CAP).map((entry) => ({
        id: entry.id,
        organisation: entry.organisationName,
        title: entry.title,
        startYear: entry.startYear,
        startMonth: entry.startMonth,
        endYear: entry.endYear,
        endMonth: entry.endMonth,
        source: entry.source,
        resumeImportId: entry.resumeImportId,
      })),
      fields,
      skipped: reviewSkipped(applied?.applied),
      truncated: {
        education: education.length > REVIEW_ITEM_CAP,
        experience: experience.length > REVIEW_ITEM_CAP,
        fields: fields.length > REVIEW_ITEM_CAP,
      },
    };
  }

  async applyResumeReview(userId: string, dto: ProfileResumeReviewDto) {
    if (dto.action === 'discard' && dto.confirm !== true) {
      throw new BadRequestException('Confirm discard before removing review items');
    }
    await this.assertOwnAccount(userId);

    const changed = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT user_id FROM users WHERE user_id = ${userId}::uuid FOR UPDATE`;
      const importId = await this.latestImportId(userId, tx);
      const educationIds = [...new Set(dto.educationIds ?? [])];
      const experienceIds = [...new Set(dto.experienceIds ?? [])];
      const fields = [...new Set(dto.fields ?? [])];
      const [educationRows, experienceRows, user] = await Promise.all([
        educationIds.length
          ? tx.userEducation.findMany({
              where: { userId, id: { in: educationIds }, reviewState: 'review' },
              select: { id: true },
            })
          : Promise.resolve([]),
        experienceIds.length
          ? tx.userEmployment.findMany({
              where: { userId, id: { in: experienceIds }, reviewState: 'review' },
              select: { id: true },
            })
          : Promise.resolve([]),
        tx.user.findUnique({
          where: { id: userId },
          select: {
            socialLinks: true,
            resumeFieldSources: true,
            legacyReview: true,
          },
        }),
      ]);
      if (!user) throw new HttpException('Account not found', HttpStatus.NOT_FOUND);
      if (
        educationRows.length !== educationIds.length ||
        experienceRows.length !== experienceIds.length
      ) {
        throw new BadRequestException('A review item no longer exists; refresh your profile');
      }

      const userLegacy = asLegacyReview(user.legacyReview);
      const userSources = asFieldSources(user.resumeFieldSources);
      const availableFields = new Set(
        fields.filter((field) =>
          Boolean(userLegacy[FIELD_FOR_REVIEW[field]]) ||
          hiddenField(FIELD_FOR_REVIEW[field], userLegacy, userSources, importId),
        ),
      );
      const legacy = asLegacyReview(user.legacyReview);
      const sources = asFieldSources(user.resumeFieldSources);
      if (fields.some((field) => !availableFields.has(field))) {
        throw new BadRequestException('A review field no longer exists; refresh your profile');
      }
      const data: Prisma.UserUpdateInput = {};
      const social =
        user.socialLinks && typeof user.socialLinks === 'object' && !Array.isArray(user.socialLinks)
          ? { ...(user.socialLinks as Record<string, unknown>) }
          : {};
      let socialChanged = false;

      for (const field of fields) {
        const profileField = FIELD_FOR_REVIEW[field];
        const entry = legacy[profileField];
        const ownedByCurrentImport = userSources[profileField] === importId;
        delete legacy[profileField];
        delete sources[profileField];

        if (dto.action === 'keep') {
          if (!entry) continue;
          const value = entry.value;
          if (profileField === 'bio') data.bio = typeof value === 'string' ? value : null;
          if (profileField === 'location') data.location = typeof value === 'string' ? value : null;
          if (profileField === 'portfolio') data.portfolioUrl = typeof value === 'string' ? value : null;
          if (profileField === 'skills') {
            data.skills = Array.isArray(value) ? value.map((skill) => String(skill)) : [];
          }
          if (profileField === 'languages') {
            data.languages = toStoredLanguageList(value) as unknown as Prisma.InputJsonValue;
          }
          if (profileField === 'certifications') {
            data.certifications = toStoredCertificationList(value) as unknown as Prisma.InputJsonValue;
          }
          if (profileField === 'linkedin') {
            if (typeof value === 'string' && value) social.linkedin = value;
            else delete social.linkedin;
            socialChanged = true;
          }
          continue;
        }

        if (ownedByCurrentImport) continue;
        if (profileField === 'bio') data.bio = null;
        if (profileField === 'location') data.location = null;
        if (profileField === 'portfolio') data.portfolioUrl = null;
        if (profileField === 'skills') data.skills = [];
        if (profileField === 'languages') data.languages = [] as unknown as Prisma.InputJsonValue;
        if (profileField === 'certifications') data.certifications = [] as unknown as Prisma.InputJsonValue;
        if (profileField === 'linkedin') {
          delete social.linkedin;
          socialChanged = true;
        }
      }
      if (socialChanged) data.socialLinks = social as Prisma.InputJsonValue;
      data.legacyReview = legacy as unknown as Prisma.InputJsonValue;
      data.resumeFieldSources = sources as Prisma.InputJsonValue;
      await tx.user.update({ where: { id: userId }, data });

      const rowData = dto.action === 'keep'
        ? { reviewState: 'active', source: 'manual', resumeImportId: null }
        : undefined;
      if (educationIds.length) {
        if (dto.action === 'keep') {
          await tx.userEducation.updateMany({
            where: { userId, id: { in: educationIds }, reviewState: 'review' },
            data: rowData!,
          });
        } else {
          await tx.userEducation.deleteMany({
            where: { userId, id: { in: educationIds }, reviewState: 'review' },
          });
        }
      }
      if (experienceIds.length) {
        if (dto.action === 'keep') {
          await tx.userEmployment.updateMany({
            where: { userId, id: { in: experienceIds }, reviewState: 'review' },
            data: rowData!,
          });
        } else {
          await tx.userEmployment.deleteMany({
            where: { userId, id: { in: experienceIds }, reviewState: 'review' },
          });
        }
      }

      const rowChanges = educationIds.length + experienceIds.length;
      if (rowChanges) await this.affiliations.syncUser(tx, userId);
      if (rowChanges || fields.length) {
        await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, tx);
        await this.audit?.logAction(
          {
            actorId: userId,
            actorType: 'user',
            action: 'profile_resume_review',
            entityType: 'user',
            entityId: userId,
            newValue: {
              action: dto.action,
              education: dto.action === 'keep' ? educationIds.length : educationIds.length,
              experience: experienceIds.length,
              fields: fields.length,
            },
          },
          tx,
        );
      }
      return { education: educationIds.length, experience: experienceIds.length, fields: fields.length };
    });

    const [review, profile] = await Promise.all([
      this.getResumeReview(userId),
      this.getSetup(userId),
    ]);
    return { review, profile, changed };
  }

  /**
   * Step 1: username (30-day change rule + unique), location, About me and
   * personas. Absent fields are left untouched - the screen saves only what
   * it holds.
   */
  async saveStep1(userId: string, dto: ProfileStep1Dto) {
    const current = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        username: true, usernameChangedAt: true, dateOfBirth: true, createdAt: true, avatarUrl: true,
        bio: true, location: true, resumeFieldSources: true, legacyReview: true,
      },
    });

    if (!current) {
      throw new HttpException(
        { statusCode: HttpStatus.NOT_FOUND, message: 'Account not found' },
        HttpStatus.NOT_FOUND,
      );
    }

    const data: {
      username?: string;
      usernameChangedAt?: Date;
      location?: string | null;
      bio?: string | null;
      avatarUrl?: string | null;
      accountRole?: string[];
      dateOfBirth?: Date;
      resumeFieldSources?: Prisma.InputJsonValue;
      legacyReview?: Prisma.InputJsonValue;
    } = {};

    if (dto.username !== undefined && dto.username !== current.username) {
      const cooldownMs =
        PROFILE_LIMITS.USERNAME_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
      if (
        current.usernameChangedAt &&
        Date.now() - current.usernameChangedAt.getTime() < cooldownMs
      ) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: PROFILE_MESSAGES.USERNAME_COOLDOWN,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      const taken = await this.prisma.user.findFirst({
        where: { username: dto.username, NOT: { id: userId } },
        select: { id: true },
      });
      if (taken) {
        throw new ConflictException(PROFILE_MESSAGES.USERNAME_TAKEN);
      }

      data.username = dto.username;
      data.usernameChangedAt = new Date();
    }

    if (dto.dateOfBirth) {
      const dateOfBirth = parseDateOfBirth(dto.dateOfBirth);
      assertCanChangeDateOfBirth(current, dateOfBirth);
      data.dateOfBirth = dateOfBirth;
    }
    if (dto.location !== undefined) data.location = dto.location;
    if (dto.about !== undefined) data.bio = dto.about;
    const fieldSources = asFieldSources(current.resumeFieldSources);
    const legacyReview = asLegacyReview(current.legacyReview);
    let sourcesChanged = false;
    let legacyChanged = false;
    const releaseField = (field: ProfileField) => {
      if (fieldSources[field]) { delete fieldSources[field]; sourcesChanged = true; }
      if (legacyReview[field]) { delete legacyReview[field]; legacyChanged = true; }
    };
    if (dto.location !== undefined) releaseField('location');
    if (dto.about !== undefined) releaseField('bio');
    if (sourcesChanged) data.resumeFieldSources = fieldSources as Prisma.InputJsonValue;
    if (legacyChanged) data.legacyReview = legacyReview as unknown as Prisma.InputJsonValue;
    if (dto.avatarUrl !== undefined) {
      const accepted = this.media
        ? await this.media.acceptImageField(userId, dto.avatarUrl, current.avatarUrl, ['avatar'])
        : dto.avatarUrl;
      data.avatarUrl = accepted ?? null;
    }
    if (dto.personas !== undefined) data.accountRole = dto.personas;

    if (Object.keys(data).length > 0) {
      try {
        await this.prisma.user.update({ where: { id: userId }, data });
        await this.events?.add({ subject: SUBJECT_USER, payload: { userId }, requestId: undefined }, this.prisma);
      } catch (error) {
        // Two people submitting the same new username at once: the unique
        // index decides, and the loser gets the same 409 as the pre-check.
        if (
          error instanceof Error &&
          'code' in error &&
          (error as { code?: string }).code === 'P2002'
        ) {
          throw new ConflictException(PROFILE_MESSAGES.USERNAME_TAKEN);
        }
        throw error;
      }
    }

    return this.getSetup(userId);
  }

  /**
   * Step 2: legacy requests replace present blocks. Identifier-aware requests
   * retain included rows; append-only requests only add new rows. An absent
   * block keeps its rows.
   */
  /**
   * M2-4-05: the profile-setup save API. Every route runs behind the global
   * SessionGuard and writes only the signed-in person's own row - there is no
   * userId in any path, so one person can never reach another's profile.
   */
  async saveStep2(userId: string, dto: ProfileStep2Dto) {
    await this.assertOwnAccount(userId);
    const importId = await this.latestImportId(userId);
    const active = activeRowWhere(importId);

    for (const entry of dto.education ?? []) {
      this.assertDateRange(entry);
    }
    for (const entry of dto.experience ?? []) {
      this.assertDateRange(entry);
    }

    // Page links (LinkedIn-style): unknown pages are a 400; a page whose
    // admin removed this person is saved as plain text, not linked.
    const { blocked } = await this.affiliations.checkLinks(userId, [
      ...(dto.education ?? []).map((entry) => ({ institutionId: entry.institutionId })),
      ...(dto.experience ?? []).map((entry) => ({
        organizationId: entry.organizationId,
        institutionId: entry.institutionId,
      })),
    ]);
    const linkTo = (kind: 'organization' | 'institution', id?: string | null) =>
      id && !blocked.has(`${kind}:${id}`) ? id : null;

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT user_id FROM users WHERE user_id = ${userId}::uuid FOR UPDATE`;
      if (dto.education !== undefined) {
        const ids = dto.education.flatMap((entry) => entry.id ? [entry.id] : []);
        if (dto.appendOnly) {
          if (ids.length) throw new HttpException('Cannot append an existing education entry', HttpStatus.BAD_REQUEST);
          const current = await tx.userEducation.findMany({
            where: { userId, ...active },
            take: PROFILE_LIMITS.EDUCATION_ENTRIES_MAX + 1,
            select: { institutionName: true, startYear: true },
          });
          if (current.length + dto.education.length > PROFILE_LIMITS.EDUCATION_ENTRIES_MAX) {
            throw new HttpException('Too many education entries; refresh your profile', HttpStatus.CONFLICT);
          }
          const keys = new Set(current.map((row) => resumeEntryKey(row.institutionName, row.startYear)));
          for (const entry of dto.education) {
            const key = resumeEntryKey(entry.institution, entry.startYear);
            if (keys.has(key)) throw new HttpException('Education entry already exists; refresh your profile', HttpStatus.CONFLICT);
            keys.add(key);
          }
        }
        if (dto.preserveIds && new Set(ids).size !== ids.length) {
          throw new HttpException('Duplicate education entry', HttpStatus.BAD_REQUEST);
        }
        const existing = dto.preserveIds && ids.length
          ? await tx.userEducation.findMany({
              where: { userId, id: { in: ids }, ...active },
              select: {
                id: true, source: true, institutionName: true, institutionId: true,
                qualificationLevel: true, degreeField: true,
                startYear: true, startMonth: true, endYear: true, endMonth: true, grade: true,
              },
            })
          : [];
        if (dto.preserveIds && existing.length !== ids.length) {
          throw new HttpException('Education entry no longer exists', HttpStatus.CONFLICT);
        }
        if (!dto.appendOnly) {
          await tx.userEducation.deleteMany({
            where: dto.preserveIds
              ? { userId, id: { notIn: ids }, ...active }
              : { userId, ...active },
          });
        }
        if (dto.preserveIds && !dto.appendOnly) {
          for (const entry of dto.education) {
            if (!entry.id) continue;
            const previous = existing.find((row) => row.id === entry.id);
            if (!previous) throw new HttpException('Education entry no longer exists', HttpStatus.CONFLICT);
            const institutionId = linkTo('institution', entry.institutionId);
            const changedInstitution =
              previous.institutionName !== entry.institution || previous.institutionId !== institutionId;
            const text = (value: string | null | undefined) => (value ?? '').trim();
            const changed =
              changedInstitution ||
              previous.qualificationLevel !== entry.level ||
              text(previous.degreeField) !== text(entry.degree) ||
              (previous.startYear ?? null) !== (entry.startYear ?? null) ||
              (previous.startMonth ?? null) !== (entry.startMonth ?? null) ||
              (previous.endYear ?? null) !== (entry.endYear ?? null) ||
              (previous.endMonth ?? null) !== (entry.endMonth ?? null) ||
              text(previous.grade) !== text(entry.grade);
            const updated = await tx.userEducation.updateMany({
              where: {
                id: entry.id, userId, ...active,
                institutionName: previous.institutionName, institutionId: previous.institutionId,
              },
              data: {
                institutionName: entry.institution,
                institutionId,
                qualificationLevel: entry.level,
                degreeField: entry.degree ?? null,
                startYear: entry.startYear ?? null,
                startMonth: entry.startMonth ?? null,
                endYear: entry.endYear ?? null,
                endMonth: entry.endMonth ?? null,
                grade: entry.grade ?? null,
                ...(changed ? { source: 'manual', resumeImportId: null } : {}),
                ...(changedInstitution ? { verifiedAt: null, verifiedEmailHash: null } : {}),
              },
            });
            if (updated.count !== 1) {
              throw new HttpException('Education entry changed; reload your profile', HttpStatus.CONFLICT);
            }
          }
        }
        const newEducation = dto.preserveIds
          ? dto.education.filter((entry) => !entry.id)
          : dto.education;
        if (newEducation.length > 0) {
          await tx.userEducation.createMany({
            data: newEducation.map((entry) => ({
              userId,
              institutionName: entry.institution,
              institutionId: linkTo('institution', entry.institutionId),
              qualificationLevel: entry.level,
              degreeField: entry.degree ?? null,
              startYear: entry.startYear ?? null,
              startMonth: entry.startMonth ?? null,
              endYear: entry.endYear ?? null,
              endMonth: entry.endMonth ?? null,
              grade: entry.grade ?? null,
            })),
          });
        }
      }

      if (dto.experience !== undefined) {
        const ids = dto.experience.flatMap((entry) => entry.id ? [entry.id] : []);
        if (dto.appendOnly) {
          if (ids.length) throw new HttpException('Cannot append an existing experience entry', HttpStatus.BAD_REQUEST);
          const current = await tx.userEmployment.findMany({
            where: { userId, ...active },
            take: PROFILE_LIMITS.EXPERIENCE_ENTRIES_MAX + 1,
            select: { organisationName: true, title: true, startYear: true },
          });
          if (current.length + dto.experience.length > PROFILE_LIMITS.EXPERIENCE_ENTRIES_MAX) {
            throw new HttpException('Too many experience entries; refresh your profile', HttpStatus.CONFLICT);
          }
          const keys = new Set(current.map((row) => resumeEntryKey(row.organisationName, row.title, row.startYear)));
          for (const entry of dto.experience) {
            const key = resumeEntryKey(entry.organisation, entry.title, entry.startYear);
            if (keys.has(key)) throw new HttpException('Experience entry already exists; refresh your profile', HttpStatus.CONFLICT);
            keys.add(key);
          }
        }
        if (dto.preserveIds && new Set(ids).size !== ids.length) {
          throw new HttpException('Duplicate experience entry', HttpStatus.BAD_REQUEST);
        }
        const existing = dto.preserveIds && ids.length
          ? await tx.userEmployment.findMany({
              where: { userId, id: { in: ids }, ...active },
              select: {
                id: true, source: true, organisationName: true, organizationId: true, institutionId: true,
                title: true, projects: true,
                startYear: true, startMonth: true, endYear: true, endMonth: true,
              },
            })
          : [];
        if (dto.preserveIds && existing.length !== ids.length) {
          throw new HttpException('Experience entry no longer exists', HttpStatus.CONFLICT);
        }
        if (!dto.appendOnly) {
          await tx.userEmployment.deleteMany({
            where: dto.preserveIds
              ? { userId, id: { notIn: ids }, ...active }
              : { userId, ...active },
          });
        }
        if (dto.preserveIds && !dto.appendOnly) {
          for (const entry of dto.experience) {
            if (!entry.id) continue;
            const previous = existing.find((row) => row.id === entry.id);
            if (!previous) throw new HttpException('Experience entry no longer exists', HttpStatus.CONFLICT);
            const organizationId = linkTo('organization', entry.organizationId);
            const institutionId = linkTo('institution', entry.institutionId);
            const changedOrganisation =
              previous.organisationName !== entry.organisation ||
              previous.organizationId !== organizationId || previous.institutionId !== institutionId;
            const changed =
              changedOrganisation ||
              previous.title !== entry.title ||
              (previous.startYear ?? null) !== (entry.startYear ?? null) ||
              (previous.startMonth ?? null) !== (entry.startMonth ?? null) ||
              (previous.endYear ?? null) !== (entry.endYear ?? null) ||
              (previous.endMonth ?? null) !== (entry.endMonth ?? null) ||
              (entry.projects !== undefined &&
                JSON.stringify(previous.projects ?? []) !== JSON.stringify(entry.projects ?? []));
            const updated = await tx.userEmployment.updateMany({
              where: {
                id: entry.id, userId, ...active,
                organisationName: previous.organisationName,
                organizationId: previous.organizationId, institutionId: previous.institutionId,
              },
              data: {
                organisationName: entry.organisation,
                organizationId,
                institutionId,
                projects: entry.projects
                  ? (entry.projects as unknown as Prisma.InputJsonValue)
                  : undefined,
                title: entry.title,
                startYear: entry.startYear ?? null,
                startMonth: entry.startMonth ?? null,
                endYear: entry.endYear ?? null,
                endMonth: entry.endMonth ?? null,
                ...(changed ? { source: 'manual', resumeImportId: null } : {}),
                ...(changedOrganisation ? { verifiedAt: null, verifiedEmailHash: null } : {}),
              },
            });
            if (updated.count !== 1) {
              throw new HttpException('Experience entry changed; reload your profile', HttpStatus.CONFLICT);
            }
          }
        }
        const newExperience = dto.preserveIds
          ? dto.experience.filter((entry) => !entry.id)
          : dto.experience;
        if (newExperience.length > 0) {
          await tx.userEmployment.createMany({
            data: newExperience.map((entry) => ({
              userId,
              organisationName: entry.organisation,
              organizationId: linkTo('organization', entry.organizationId),
              institutionId: linkTo('institution', entry.institutionId),
              projects: entry.projects
                ? (entry.projects as unknown as Prisma.InputJsonValue)
                : undefined,
              title: entry.title,
              startYear: entry.startYear ?? null,
              startMonth: entry.startMonth ?? null,
              endYear: entry.endYear ?? null,
              endMonth: entry.endMonth ?? null,
            })),
          });
        }
      }

      // The People tabs follow the profile in the same transaction.
      if (dto.education !== undefined || dto.experience !== undefined) {
        await this.affiliations.syncUser(tx, userId);
      }
      if (dto.education !== undefined || dto.experience !== undefined) {
        await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, tx);
      }
    });

    return this.getSetup(userId);
  }

  /** Step 3: skills, languages, certifications and links. */
  async saveStep3(userId: string, dto: ProfileStep3Dto) {
    await this.assertOwnAccount(userId);

    const current = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        skills: true,
        languages: true,
        certifications: true,
        socialLinks: true,
        portfolioUrl: true,
        resumeFieldSources: true,
        legacyReview: true,
      },
    });
    if (!current) {
      throw new HttpException(
        { statusCode: HttpStatus.NOT_FOUND, message: 'Account not found' },
        HttpStatus.NOT_FOUND,
      );
    }

    const data: {
      skills?: string[];
      languages?: { language: string; level: string }[];
      certifications?: Prisma.InputJsonValue;
      socialLinks?: Prisma.InputJsonValue | typeof Prisma.JsonNull;
      portfolioUrl?: string | null;
      resumeFieldSources?: Prisma.InputJsonValue;
      legacyReview?: Prisma.InputJsonValue;
    } = {};
    const fieldSources = asFieldSources(current.resumeFieldSources);
    const legacyReview = asLegacyReview(current.legacyReview);
    let sourcesChanged = false;
    let legacyChanged = false;
    const release = (field: ProfileField) => {
      if (fieldSources[field]) {
        delete fieldSources[field];
        sourcesChanged = true;
      }
      if (legacyReview[field]) {
        delete legacyReview[field];
        legacyChanged = true;
      }
    };

    if (dto.skills !== undefined) {
      data.skills = dto.skills;
      if (JSON.stringify(dto.skills) !== JSON.stringify(current.skills)) release('skills');
    }
    if (dto.languages !== undefined) {
      data.languages = dto.languages.map((entry) => {
        // { name, level } and the legacy { language, level } both land here.
        const name = (entry.name ?? entry.language ?? '').trim();
        if (!name) {
          throw new HttpException(
            {
              statusCode: HttpStatus.BAD_REQUEST,
              message: 'Each language needs a name',
            },
            HttpStatus.BAD_REQUEST,
          );
        }
        return { language: name, level: entry.level };
      });
      if (JSON.stringify(data.languages) !== JSON.stringify(current.languages ?? [])) release('languages');
    }
    if (dto.certifications !== undefined) {
      const certifications = dto.certifications.map((entry) => ({
        name: entry.name,
        issuer: entry.issuer,
        year: entry.year ?? null,
        credential_url: entry.credentialUrl ?? null,
      }));
      data.certifications = certifications;
      if (JSON.stringify(certifications) !== JSON.stringify(current.certifications ?? [])) release('certifications');
    }
    if (dto.linkedin !== undefined) {
      data.socialLinks = dto.linkedin
        ? { linkedin: dto.linkedin }
        : Prisma.JsonNull;
      if ((dto.linkedin || null) !== socialLinksLinkedin(current.socialLinks)) release('linkedin');
    }
    if (dto.portfolio !== undefined) {
      data.portfolioUrl = dto.portfolio;
      if ((dto.portfolio || null) !== (current.portfolioUrl || null)) release('portfolio');
    }
    if (sourcesChanged) data.resumeFieldSources = fieldSources as Prisma.InputJsonValue;
    if (legacyChanged) data.legacyReview = legacyReview as unknown as Prisma.InputJsonValue;

    if (Object.keys(data).length > 0) {
      await this.prisma.user.update({ where: { id: userId }, data });
      await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, this.prisma);
    }

    return this.getSetup(userId);
  }

  /** The account page's privacy settings. */
  async getPrivacy(userId: string) {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        visibility: true,
        visibilityAudience: true,
        visibilityPeople: true,
        hideContactInfo: true,
        allowAlertMatching: true,
      },
    });
    if (!row) {
      throw new HttpException(
        { statusCode: HttpStatus.NOT_FOUND, message: 'Account not found' },
        HttpStatus.NOT_FOUND,
      );
    }
    return row;
  }

  /** Saves any of the privacy settings and returns all of them. */
  async savePrivacy(userId: string, dto: ProfilePrivacyDto) {
    await this.assertOwnAccount(userId);

    const data: {
      visibility?: string;
      visibilityAudience?: string[];
      visibilityPeople?: string[];
      hideContactInfo?: boolean;
      allowAlertMatching?: boolean;
    } = {};
    if (dto.hideContactInfo !== undefined)
      data.hideContactInfo = dto.hideContactInfo;
    if (dto.allowAlertMatching !== undefined)
      data.allowAlertMatching = dto.allowAlertMatching;
    Object.assign(data, await this.visibilityChanges(userId, dto));

    if (Object.keys(data).length > 0) {
      await this.prisma.user.update({ where: { id: userId }, data });
      await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, this.prisma);
    }
    return this.getPrivacy(userId);
  }

  /**
   * Works out the visibility columns for a privacy save. The audience and the
   * named people only mean something under `custom`; under public or private
   * they are cleared, so a stale choice never lingers. A custom profile has
   * to name at least one group or person, otherwise it would be private by
   * accident.
   */
  private async visibilityChanges(
    userId: string,
    dto: ProfilePrivacyDto,
  ): Promise<{
    visibility?: string;
    visibilityAudience?: string[];
    visibilityPeople?: string[];
  }> {
    const touched =
      dto.visibility !== undefined ||
      dto.visibilityAudience !== undefined ||
      dto.visibilityPeople !== undefined;
    if (!touched) return {};

    const current = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        visibility: true,
        visibilityAudience: true,
        visibilityPeople: true,
      },
    });
    const visibility = dto.visibility ?? current?.visibility ?? 'public';

    if (visibility !== 'custom') {
      return { visibility, visibilityAudience: [], visibilityPeople: [] };
    }

    const visibilityAudience =
      dto.visibilityAudience ?? current?.visibilityAudience ?? [];
    const visibilityPeople =
      dto.visibilityPeople ?? current?.visibilityPeople ?? [];
    if (visibilityAudience.length === 0 && visibilityPeople.length === 0) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: PROFILE_MESSAGES.CUSTOM_AUDIENCE_REQUIRED,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
    return { visibility, visibilityAudience, visibilityPeople };
  }

  /**
   * The live check behind the step-1 username field. The person's own current
   * username is available (keeping it must not look taken).
   */
  async checkUsernameAvailable(userId: string, username: string) {
    const taken = await this.prisma.user.findFirst({
      where: { username, NOT: { id: userId } },
      select: { id: true },
    });

    return { username, available: !taken };
  }

  private async assertOwnAccount(userId: string): Promise<void> {
    const exists = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!exists) {
      throw new HttpException(
        { statusCode: HttpStatus.NOT_FOUND, message: 'Account not found' },
        HttpStatus.NOT_FOUND,
      );
    }
  }

  /**
   * The end of an entry may not come before its start. Months only count when
   * both ends have a year, and a missing month is read as January for the
   * start and December for the end so a year-only entry is never "backwards".
   */
  private assertDateRange(entry: {
    startYear?: number;
    startMonth?: number;
    endYear?: number;
    endMonth?: number;
  }): void {
    if (entry.startYear === undefined || entry.endYear === undefined) return;

    const start = entry.startYear * 12 + (entry.startMonth ?? 1);
    const end = entry.endYear * 12 + (entry.endMonth ?? 12);
    if (end < start) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'End date cannot be before the start date',
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /** Sets (or clears, with null) the cover across the person's profile card. */
  async saveCover(
    userId: string,
    cover: string | null | undefined,
  ): Promise<{ coverUrl: string | null }> {
    if (this.media && cover !== undefined) {
      const current = await this.prisma.user.findUnique({ where: { id: userId }, select: { coverUrl: true } });
      cover = await this.media.acceptImageField(userId, cover, current?.coverUrl, ['cover']);
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { coverUrl: cover ?? null },
      select: { coverUrl: true },
    });
    await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, this.prisma);
    return { coverUrl: updated.coverUrl };
  }

  /**
   * Another person's cover, only when their profile is public — the same
   * asymmetry as the embedded feed profile: public cover, else null, never
   * the existence of the row.
   */
  async publicCoverOf(userId: string): Promise<{ coverUrl: string | null }> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { visibility: true, coverUrl: true },
    });
    if (!row || row.visibility !== 'public') return { coverUrl: null };
    return { coverUrl: row.coverUrl };
  }

  private presentSetup(
    row: SetupRow,
    importId: string | null,
    legacy: LegacyReview,
    sources: Partial<Record<ProfileField, string>>,
  ) {
    const visible = <T>(field: ProfileField, value: T, empty: T) =>
      displayField(field, value, empty, legacy, sources, importId);
    return {
      username: row.username,
      location: visible('location', row.location, null),
      dateOfBirth: formatDateOfBirth(row.dateOfBirth),
      about: visible('bio', row.bio, null),
      avatarUrl: row.avatarUrl,
      coverUrl: row.coverUrl,
      personas: row.accountRole,
      education: row.educations.map((entry) => ({
        id: entry.id,
        institution: entry.institutionName,
        institutionId: entry.institutionId,
        page: entry.institution
          ? { kind: 'institution' as const, slug: entry.institution.slug, name: entry.institution.name }
          : null,
        level: entry.qualificationLevel,
        degree: entry.degreeField,
        startYear: entry.startYear,
        startMonth: entry.startMonth,
        endYear: entry.endYear,
        endMonth: entry.endMonth,
        grade: entry.grade,
      })),
      experience: row.employment.map((entry) => ({
        id: entry.id,
        organisation: entry.organisationName,
        organizationId: entry.organizationId,
        institutionId: entry.institutionId,
        page: entry.organization
          ? { kind: 'organization' as const, slug: entry.organization.slug, name: entry.organization.legalName }
          : entry.institution
            ? { kind: 'institution' as const, slug: entry.institution.slug, name: entry.institution.name }
            : null,
        projects: asProjectList(entry.projects),
        title: entry.title,
        startYear: entry.startYear,
        startMonth: entry.startMonth,
        endYear: entry.endYear,
        endMonth: entry.endMonth,
      })),
      skills: visible('skills', row.skills, [] as string[]),
      languages: visible('languages', asLanguageList(row.languages), [] as ReturnType<typeof asLanguageList>),
      certifications: visible(
        'certifications',
        asCertificationList(row.certifications),
        [] as CertificationView[],
      ),
      linkedin: visible('linkedin', socialLinksLinkedin(row.socialLinks), null),
      portfolio: visible('portfolio', row.portfolioUrl, null),
    };
  }
}
