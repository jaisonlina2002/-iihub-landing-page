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
      include: {
        educations: { orderBy: [{ endYear: 'desc' }, { startYear: 'desc' }], take: 10 },
        employment: { orderBy: [{ endYear: 'desc' }, { startYear: 'desc' }], take: 10 },
      },
    });
    if (!user) throw new NotFoundException('Person not found');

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
    const latest = user.employment[0];
    const headline = latest ? [latest.title, latest.organisationName].filter(Boolean).join(' · ') || null : null;

    let view: 'full' | 'card' = 'full';
    if (!isSelf) {
      const viewer = await this.prisma.user.findUnique({ where: { id: viewerId }, select: { username: true } });
      const shares = await this.sharedGroups(viewerId, user.id);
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
    return {
      ...card,
      headline,
      view,
      coverUrl: user.coverUrl,
      location: user.location,
      bio: user.bio,
      personas: user.accountRole,
      verified: user.verificationBadge,
      skills: user.skills.slice(0, 30),
      languages: asList(user.languages, 15),
      certifications: asList(user.certifications, 10),
      linkedin: typeof links.linkedin === 'string' ? links.linkedin : null,
      portfolio: user.portfolioUrl,
      education: user.educations.map((e) => ({
        institution: e.institutionName,
        level: e.qualificationLevel,
        degree: e.degreeField,
        startYear: e.startYear,
        endYear: e.endYear,
        verified: e.verifiedAt !== null,
      })),
      experience: user.employment.map((e) => ({
        organisation: e.organisationName,
        title: e.title,
        startYear: e.startYear,
        endYear: e.endYear,
        verified: e.verifiedAt !== null,
      })),
    };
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
  private async sharedGroups(viewerId: string, otherId: string): Promise<Shares> {
    const [row] = await this.prisma.$queryRaw<{ college: boolean; school: boolean; work: boolean }[]>(Prisma.sql`
      SELECT
        EXISTS (SELECT 1 FROM user_education a JOIN user_education b ON a.institution_id = b.institution_id
                 WHERE a.user_id = ${viewerId}::uuid AND b.user_id = ${otherId}::uuid
                   AND a.institution_id IS NOT NULL
                   AND a.qualification_level NOT IN ('school', 'higher_secondary')
                   AND b.qualification_level NOT IN ('school', 'higher_secondary')) AS college,
        EXISTS (SELECT 1 FROM user_education a JOIN user_education b ON a.institution_id = b.institution_id
                 WHERE a.user_id = ${viewerId}::uuid AND b.user_id = ${otherId}::uuid
                   AND a.institution_id IS NOT NULL
                   AND a.qualification_level IN ('school', 'higher_secondary')
                   AND b.qualification_level IN ('school', 'higher_secondary')) AS school,
        EXISTS (SELECT 1 FROM user_employment a JOIN user_employment b ON a.organization_id = b.organization_id
                 WHERE a.user_id = ${viewerId}::uuid AND b.user_id = ${otherId}::uuid
                   AND a.organization_id IS NOT NULL) AS work
    `);
    return row ?? { college: false, school: false, work: false };
  }
}
