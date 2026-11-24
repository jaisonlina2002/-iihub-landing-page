import {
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
import {
  planChangesProfile,
  planResumeSync,
  type ProfileCertification,
  type ResumeSyncSummary,
} from './resume/resume-profile-sync';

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
  educations: {
    id: string;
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

const SETUP_SELECT = {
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
  educations: {
    orderBy: { startYear: 'asc' as const },
    select: {
      id: true,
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
    orderBy: { startYear: 'asc' as const },
    select: {
      id: true,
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
};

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

  /**
   * Saves what an uploaded resume contains to the person's own profile, in one
   * transaction, by the rules in resume-profile-sync.ts: no duplicates, never
   * clearing a value, never touching rows the person wrote, replacing what the
   * previous resume imported. Returns the saved profile and what changed.
   */
  async applyResume(
    userId: string,
    next: ParsedResume,
    previous: ParsedResume | null,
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
        },
      });
      if (!user) throw new HttpException('Account not found', HttpStatus.NOT_FOUND);
      const [education, experience] = await Promise.all([
        tx.userEducation.findMany({
          where: { userId },
          take: PROFILE_LIMITS.EDUCATION_ENTRIES_MAX + 10,
          orderBy: { id: 'asc' },
          select: {
            id: true, institutionName: true, qualificationLevel: true, degreeField: true,
            startYear: true, startMonth: true, endYear: true, endMonth: true, grade: true,
          },
        }),
        tx.userEmployment.findMany({
          where: { userId },
          take: PROFILE_LIMITS.EXPERIENCE_ENTRIES_MAX + 10,
          orderBy: { id: 'asc' },
          select: {
            id: true, organisationName: true, title: true,
            startYear: true, startMonth: true, endYear: true, endMonth: true,
          },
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

      const plan = planResumeSync(
        {
          bio: user.bio,
          location: user.location,
          linkedin: socialLinksLinkedin(user.socialLinks),
          portfolio: user.portfolioUrl,
          skills: user.skills,
          languages,
          certifications,
          education,
          experience,
        },
        next,
        previous,
      );
      if (!planChangesProfile(plan)) return plan.summary;

      const data: Prisma.UserUpdateInput = {};
      if (plan.bio !== undefined) data.bio = plan.bio;
      if (plan.location !== undefined) data.location = plan.location;
      if (plan.linkedin !== undefined) {
        const social =
          user.socialLinks && typeof user.socialLinks === 'object' && !Array.isArray(user.socialLinks)
            ? (user.socialLinks as Record<string, unknown>)
            : {};
        data.socialLinks = { ...social, linkedin: plan.linkedin } as Prisma.InputJsonValue;
      }
      if (plan.portfolio !== undefined) data.portfolioUrl = plan.portfolio;
      if (plan.skills !== undefined) data.skills = plan.skills;
      if (plan.languages !== undefined) data.languages = plan.languages as Prisma.InputJsonValue;
      if (plan.certifications !== undefined) data.certifications = plan.certifications as unknown as Prisma.InputJsonValue;
      if (Object.keys(data).length) await tx.user.update({ where: { id: userId }, data });

      if (plan.education.remove.length) {
        await tx.userEducation.deleteMany({ where: { userId, id: { in: plan.education.remove } } });
      }
      for (const { id, data: row } of plan.education.update) {
        // A corrected name is no longer the name someone verified.
        await tx.userEducation.updateMany({ where: { id, userId }, data: { ...row, verifiedAt: null, verifiedEmailHash: null } });
      }
      if (plan.education.create.length) {
        await tx.userEducation.createMany({ data: plan.education.create.map((row) => ({ userId, ...row })) });
      }
      if (plan.experience.remove.length) {
        await tx.userEmployment.deleteMany({ where: { userId, id: { in: plan.experience.remove } } });
      }
      for (const { id, data: row } of plan.experience.update) {
        await tx.userEmployment.updateMany({ where: { id, userId }, data: { ...row, verifiedAt: null, verifiedEmailHash: null } });
      }
      if (plan.experience.create.length) {
        await tx.userEmployment.createMany({ data: plan.experience.create.map((row) => ({ userId, ...row })) });
      }

      const entriesChanged =
        plan.education.remove.length + plan.education.update.length + plan.education.create.length +
        plan.experience.remove.length + plan.experience.update.length + plan.experience.create.length > 0;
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
      return plan.summary;
    });
    return { profile: await this.getSetup(userId), applied };
  }

  /** The whole setup state, so each step can save and reload. */
  async getSetup(userId: string) {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: SETUP_SELECT,
    });

    if (!row) {
      throw new HttpException(
        { statusCode: HttpStatus.NOT_FOUND, message: 'Account not found' },
        HttpStatus.NOT_FOUND,
      );
    }

    return this.presentSetup(row);
  }

  /**
   * Step 1: username (30-day change rule + unique), location, About me and
   * personas. Absent fields are left untouched - the screen saves only what
   * it holds.
   */
  async saveStep1(userId: string, dto: ProfileStep1Dto) {
    const current = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { username: true, usernameChangedAt: true, dateOfBirth: true, createdAt: true, avatarUrl: true },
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
            where: { userId },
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
              where: { userId, id: { in: ids } },
              select: { id: true, institutionName: true, institutionId: true },
            })
          : [];
        if (dto.preserveIds && existing.length !== ids.length) {
          throw new HttpException('Education entry no longer exists', HttpStatus.CONFLICT);
        }
        if (!dto.appendOnly) {
          await tx.userEducation.deleteMany({
            where: dto.preserveIds ? { userId, id: { notIn: ids } } : { userId },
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
            const updated = await tx.userEducation.updateMany({
              where: {
                id: entry.id, userId,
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
            where: { userId },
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
              where: { userId, id: { in: ids } },
              select: { id: true, organisationName: true, organizationId: true, institutionId: true },
            })
          : [];
        if (dto.preserveIds && existing.length !== ids.length) {
          throw new HttpException('Experience entry no longer exists', HttpStatus.CONFLICT);
        }
        if (!dto.appendOnly) {
          await tx.userEmployment.deleteMany({
            where: dto.preserveIds ? { userId, id: { notIn: ids } } : { userId },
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
            const updated = await tx.userEmployment.updateMany({
              where: {
                id: entry.id, userId,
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

    const data: {
      skills?: string[];
      languages?: { language: string; level: string }[];
      certifications?: Prisma.InputJsonValue;
      socialLinks?: Prisma.InputJsonValue | typeof Prisma.JsonNull;
      portfolioUrl?: string | null;
    } = {};

    if (dto.skills !== undefined) data.skills = dto.skills;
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
    }
    if (dto.certifications !== undefined) {
      data.certifications = dto.certifications.map((entry) => ({
        name: entry.name,
        issuer: entry.issuer,
        year: entry.year ?? null,
        credential_url: entry.credentialUrl ?? null,
      }));
    }
    if (dto.linkedin !== undefined) {
      data.socialLinks = dto.linkedin
        ? { linkedin: dto.linkedin }
        : Prisma.JsonNull;
    }
    if (dto.portfolio !== undefined) data.portfolioUrl = dto.portfolio;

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

  private presentSetup(row: SetupRow) {
    return {
      username: row.username,
      location: row.location,
      dateOfBirth: formatDateOfBirth(row.dateOfBirth),
      about: row.bio,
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
      skills: row.skills,
      languages: asLanguageList(row.languages),
      certifications: asCertificationList(row.certifications),
      linkedin: socialLinksLinkedin(row.socialLinks),
      portfolio: row.portfolioUrl,
    };
  }
}
