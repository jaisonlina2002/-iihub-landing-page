import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { ORG_PROFILE_MESSAGES } from './organisation.constants';
import type { OrgKind, OrganisationProfile } from './organisation-profile.service';

/** Only an approved, undeleted page can be opened. */
const VISIBLE_STATUS = 'approved';

export const PAGE_KINDS = ['organization', 'institution'] as const;

/**
 * What every signed-in user sees of an organisation or institution page.
 * Deliberately has no status reason, completeness or dashboard data: those
 * stay with the organisation's own admin (`GET /api/org/profile`).
 */
export interface PublicPageView {
  kind: OrgKind;
  id: string;
  slug: string;
  name: string;
  type: string;
  domain: string | null;
  verified: boolean;
  profile: OrganisationProfile;
  /** True when the caller is this page's own admin, so the UI can point them at their dashboard. */
  canManage: boolean;
}

@Injectable()
export class PagesService {
  constructor(private readonly prisma: PrismaService) {}

  async find(
    kind: OrgKind,
    slug: string,
    viewerId: string,
  ): Promise<PublicPageView> {
    if (kind === 'organization') {
      const org = await this.prisma.organization.findFirst({
        where: { slug, status: VISIBLE_STATUS, deletedAt: null },
      });
      if (!org) throw new NotFoundException(ORG_PROFILE_MESSAGES.PAGE_NOT_FOUND);

      const admin = await this.prisma.orgMember.findFirst({
        where: { orgId: org.id, userId: viewerId, role: 'admin', status: 'active' },
        select: { id: true },
      });
      return {
        kind,
        id: org.id,
        slug,
        name: org.legalName,
        type: org.orgType,
        domain: org.domain,
        verified: org.verified,
        canManage: admin !== null,
        profile: {
          about: org.about,
          city: org.city,
          website: org.website,
          linkedinUrl: org.linkedinUrl,
          contactEmail: org.contactEmail,
          tagline: org.tagline,
          industry: org.industry,
          sizeBand: org.sizeBand,
          foundedYear: org.foundedYear,
          address: org.address,
          state: null,
          establishedYear: null,
          accreditation: null,
        },
      };
    }

    const inst = await this.prisma.institution.findFirst({
      where: { slug, status: VISIBLE_STATUS, deletedAt: null },
    });
    if (!inst) throw new NotFoundException(ORG_PROFILE_MESSAGES.PAGE_NOT_FOUND);

    const admin = await this.prisma.institutionMember.findFirst({
      where: {
        institutionId: inst.institutionId,
        userId: viewerId,
        role: 'admin',
        status: 'active',
      },
      select: { id: true },
    });
    return {
      kind,
      id: inst.institutionId,
      slug,
      name: inst.name,
      type: inst.type,
      domain: inst.domain,
      verified: inst.verified,
      canManage: admin !== null,
      profile: {
        about: inst.about,
        city: inst.city,
        website: inst.website,
        linkedinUrl: inst.linkedinUrl,
        contactEmail: inst.contactEmail,
        tagline: null,
        industry: null,
        sizeBand: null,
        foundedYear: null,
        address: null,
        state: inst.state,
        establishedYear: inst.establishedYear,
        accreditation: inst.accreditation,
      },
    };
  }
}
