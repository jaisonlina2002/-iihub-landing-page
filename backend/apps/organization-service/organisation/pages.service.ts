import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { ORG_PROFILE_MESSAGES } from './organisation.constants';
import type { OrgKind, OrganisationProfile } from './organisation-profile.service';
import { fetchPublicCourses, type PublicCourseView } from './public-courses';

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
  /** Stable URL for the logo, set only while a clean logo is stored; null otherwise (the page shows initials). */
  logoUrl: string | null;
  coverUrl: string | null;
  profile: OrganisationProfile;
  /** True when the caller is this page's own admin, so the UI can point them at their dashboard. */
  canManage: boolean;
  /**
   * Institution pages only: the programmes to list on the About tab.
   * Empty for organisations. Bounded by the course cap.
   */
  courses: PublicCourseView[];
}

/** One row of the "Institutes & Labs" list: just enough to name a page and link to it. */
export interface PageListItem {
  kind: OrgKind;
  slug: string;
  name: string;
  type: string;
  city: string | null;
  verified: boolean;
  logoUrl: string | null;
}

/** Most pages one list call may return. */
export const PAGE_LIST_MAX = 20;

@Injectable()
export class PagesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The newest approved institution and organisation pages, mixed. Same rule as
   * opening one: approved, not deleted, and the page has an address (slug).
   */
  async list(limit: number): Promise<{ pages: PageListItem[] }> {
    const take = Math.min(Math.max(Math.floor(limit) || 6, 1), PAGE_LIST_MAX);
    const where = { status: VISIBLE_STATUS, deletedAt: null, slug: { not: null } };
    const [institutions, organisations] = await Promise.all([
      this.prisma.institution.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        select: { slug: true, name: true, type: true, city: true, verified: true, logoUrl: true, createdAt: true },
      }),
      this.prisma.organization.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        select: { slug: true, legalName: true, orgType: true, city: true, verified: true, logoUrl: true, createdAt: true },
      }),
    ]);

    const rows = [
      ...institutions.map((i) => ({
        at: i.createdAt,
        item: { kind: 'institution' as const, slug: i.slug as string, name: i.name, type: i.type, city: i.city, verified: i.verified, logoUrl: i.logoUrl },
      })),
      ...organisations.map((o) => ({
        at: o.createdAt,
        item: { kind: 'organization' as const, slug: o.slug as string, name: o.legalName, type: o.orgType, city: o.city, verified: o.verified, logoUrl: o.logoUrl },
      })),
    ];
    rows.sort((a, b) => b.at.getTime() - a.at.getTime());
    return { pages: rows.slice(0, take).map((r) => r.item) };
  }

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
        logoUrl: org.logoUrl,
        coverUrl: org.coverUrl,
        canManage: admin !== null,
        profile: {
          about: org.about,
          city: org.city,
          website: org.website,
          linkedinUrl: org.linkedinUrl,
          contactEmail: org.contactEmail,
          mission: org.mission,
          offerings: org.offerings,
          pincode: org.pincode,
          contactPhone: org.contactPhone,
          twitterUrl: org.twitterUrl,
          instagramUrl: org.instagramUrl,
          youtubeUrl: org.youtubeUrl,
          applyUrl: org.applyUrl,
          fundingStage: org.fundingStage,
          businessModel: org.businessModel,
          affiliation: null,
          tagline: org.tagline,
          industry: org.industry,
          sizeBand: org.sizeBand,
          foundedYear: org.foundedYear,
          address: org.address,
          state: null,
          establishedYear: null,
          accreditation: null,
        },
        courses: [],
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

    const courses = await fetchPublicCourses(this.prisma, inst.institutionId);

    return {
      kind,
      id: inst.institutionId,
      slug,
      name: inst.name,
      type: inst.type,
      domain: inst.domain,
      verified: inst.verified,
      logoUrl: inst.logoUrl,
      coverUrl: inst.coverUrl,
      canManage: admin !== null,
      profile: {
        about: inst.about,
        city: inst.city,
        website: inst.website,
        linkedinUrl: inst.linkedinUrl,
        contactEmail: inst.contactEmail,
        mission: inst.mission,
        offerings: inst.offerings,
        pincode: inst.pincode,
        contactPhone: inst.contactPhone,
        twitterUrl: inst.twitterUrl,
        instagramUrl: inst.instagramUrl,
        youtubeUrl: inst.youtubeUrl,
        applyUrl: inst.applyUrl,
        fundingStage: null,
        businessModel: null,
        affiliation: inst.affiliation,
        tagline: null,
        industry: null,
        sizeBand: null,
        foundedYear: null,
        address: null,
        state: inst.state,
        establishedYear: inst.establishedYear,
        accreditation: inst.accreditation,
      },
      courses,
    };
  }
}
