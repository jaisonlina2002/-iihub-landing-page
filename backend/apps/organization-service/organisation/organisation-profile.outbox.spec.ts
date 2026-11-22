import { jest } from '@jest/globals';

import type { PrismaService } from '../../../libs/database/postgres/prisma.service';
import type { EventOutboxService } from '../../../libs/events/event-outbox.service';
import { SUBJECT_ORG } from '../../../libs/contracts/events';
import { OrganisationProfileService } from './organisation-profile.service';

describe('OrganisationProfileService outbox', () => {
  it('emits org update when profile is updated', async () => {
    const prisma = {
      orgMember: { findFirst: jest.fn<(a: unknown) => Promise<any>>().mockResolvedValue({ org: { id: 'o1', slug: 'acme', legalName: 'Acme', domain: null, status: 'approved', verified: true, rejectionReason: null, logoUrl: null, coverUrl: null, about: null, city: null, website: null, linkedinUrl: null, contactEmail: null, mission: null, offerings: null, pincode: null, contactPhone: null, twitterUrl: null, instagramUrl: null, youtubeUrl: null, applyUrl: null, tagline: null, industry: null, sizeBand: null, foundedYear: null, address: null, fundingStage: null, businessModel: null } }) },
      institutionMember: { findFirst: jest.fn<(a: unknown) => Promise<any>>().mockResolvedValue(null) },
      organization: { update: jest.fn<(a: unknown) => Promise<any>>().mockResolvedValue({}), findFirst: jest.fn<(a: unknown) => Promise<any>>() },
    } as unknown as PrismaService;
    (prisma.organization.findFirst as any).mockResolvedValue((await (prisma.orgMember.findFirst as any)()).org);
    const events = { add: jest.fn<(e: unknown, db: unknown) => Promise<string>>().mockResolvedValue('e1') } as unknown as EventOutboxService;
    const svc = new OrganisationProfileService(prisma, undefined, events);
    await svc.update('u1', { about: 'hi' } as any);
    expect(events.add).toHaveBeenCalledWith({ subject: SUBJECT_ORG, payload: { organizationId: 'o1' } }, prisma);
  });
});
