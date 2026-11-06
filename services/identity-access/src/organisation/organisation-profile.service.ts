import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { OrganisationProfileDto } from './dto/organisation-profile.dto';
import {
  INSTITUTION_ONLY_FIELDS,
  ORG_ONLY_FIELDS,
  ORG_PROFILE_MESSAGES,
  REQUIRED_FOR_COMPLETE,
} from './organisation.constants';
import { fetchPublicCourses, type PublicCourseView } from './public-courses';

export type OrgKind = 'organization' | 'institution';

/** Fields shown for both kinds; the other kind's fields come back as null. */
export interface OrganisationProfile {
  about: string | null;
  city: string | null;
  website: string | null;
  linkedinUrl: string | null;
  contactEmail: string | null;
  tagline: string | null;
  industry: string | null;
  sizeBand: string | null;
  foundedYear: number | null;
  address: string | null;
  state: string | null;
  establishedYear: number | null;
  accreditation: string | null;
}

export interface OrganisationProfileView {
  kind: OrgKind;
  id: string;
  /** The public link: /company/<slug> or /institution/<slug>. */
  slug: string | null;
  name: string;
  /** Organisation type (startup, sme, ...) or institute type (college, university). */
  type: string;
  domain: string | null;
  status: string;
  verified: boolean;
  /** Why the platform rejected or suspended it, when it did. */
  statusReason: string | null;
  /** Stable URL for the logo, set only while a clean logo is stored; null otherwise. */
  logoUrl: string | null;
  profile: OrganisationProfile;
  completeness: { percent: number; missing: string[] };
  /**
   * Institution pages only: the programmes the admin manages, shown on the
   * public About tab. Empty for organisations, and for institutions with no
   * programmes yet.
   */
  courses: PublicCourseView[];
}

type Org = NonNullable<Awaited<ReturnType<PrismaService['organization']['findFirst']>>>;
type Institution = NonNullable<
  Awaited<ReturnType<PrismaService['institution']['findFirst']>>
>;
type Target =
  | { kind: 'organization'; id: string; row: Org }
  | { kind: 'institution'; id: string; row: Institution };

/**
 * The profile of the organisation or institute the signed-in admin runs. The
 * target is found from the session's own membership - there is no id in the
 * path to tamper with.
 */
@Injectable()
export class OrganisationProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<OrganisationProfileView> {
    return this.view(await this.load(userId));
  }

  async update(
    userId: string,
    dto: OrganisationProfileDto,
  ): Promise<OrganisationProfileView> {
    const target = await this.load(userId);

    const notFor =
      target.kind === 'organization' ? INSTITUTION_ONLY_FIELDS : ORG_ONLY_FIELDS;
    const kindName = target.kind === 'organization' ? 'company' : 'institute';
    for (const field of notFor) {
      if (dto[field] !== undefined) {
        throw new BadRequestException(
          ORG_PROFILE_MESSAGES.WRONG_KIND(field, kindName),
        );
      }
    }

    const common = {
      about: dto.about,
      city: dto.city,
      website: dto.website,
      linkedinUrl: dto.linkedinUrl,
      contactEmail: dto.contactEmail,
    };

    if (target.kind === 'organization') {
      await this.prisma.organization.update({
        where: { id: target.id },
        data: {
          ...common,
          tagline: dto.tagline,
          industry: dto.industry,
          sizeBand: dto.sizeBand,
          foundedYear: dto.foundedYear,
          address: dto.address,
        },
      });
    } else {
      await this.prisma.institution.update({
        where: { institutionId: target.id },
        data: {
          ...common,
          state: dto.state,
          establishedYear: dto.establishedYear,
          accreditation: dto.accreditation,
        },
      });
    }
    return this.view(await this.load(userId));
  }

  private async load(userId: string): Promise<Target> {
    const orgMember = await this.prisma.orgMember.findFirst({
      where: { userId, role: 'admin', status: 'active' },
      include: { org: true },
    });
    if (orgMember) {
      return { kind: 'organization', id: orgMember.org.id, row: orgMember.org };
    }

    const instMember = await this.prisma.institutionMember.findFirst({
      where: { userId, role: 'admin', status: 'active' },
      include: { institution: true },
    });
    if (instMember) {
      return {
        kind: 'institution',
        id: instMember.institution.institutionId,
        row: instMember.institution,
      };
    }
    throw new NotFoundException(ORG_PROFILE_MESSAGES.NOT_FOUND);
  }

  private async view(target: Target): Promise<OrganisationProfileView> {
    const org = target.kind === 'organization' ? target.row : null;
    const inst = target.kind === 'institution' ? target.row : null;
    const row = target.row;

    const profile: OrganisationProfile = {
      about: row.about ?? null,
      city: row.city ?? null,
      website: row.website ?? null,
      linkedinUrl: row.linkedinUrl ?? null,
      contactEmail: row.contactEmail ?? null,
      tagline: org?.tagline ?? null,
      industry: org?.industry ?? null,
      sizeBand: org?.sizeBand ?? null,
      foundedYear: org?.foundedYear ?? null,
      address: org?.address ?? null,
      state: inst?.state ?? null,
      establishedYear: inst?.establishedYear ?? null,
      accreditation: inst?.accreditation ?? null,
    };

    const required = REQUIRED_FOR_COMPLETE[
      target.kind
    ] as readonly (keyof OrganisationProfile)[];
    const missing = required.filter((field) => !profile[field]);
    const percent = Math.round(
      ((required.length - missing.length) / required.length) * 100,
    );

    const courses =
      target.kind === 'institution'
        ? await fetchPublicCourses(this.prisma, target.id)
        : [];

    return {
      kind: target.kind,
      id: target.id,
      slug: row.slug ?? null,
      name: org ? org.legalName : inst!.name,
      type: org ? org.orgType : inst!.type,
      domain: row.domain ?? null,
      status: row.status,
      verified: row.verified,
      statusReason: row.rejectionReason ?? null,
      logoUrl: row.logoUrl ?? null,
      profile,
      completeness: { percent, missing: [...missing] },
      courses,
    };
  }
}
