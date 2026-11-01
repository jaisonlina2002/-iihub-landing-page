import { describe, expect, it, jest } from '@jest/globals';

import { PAGE_LIST_MAX, PagesService } from './pages.service';

const at = (day: number) => new Date(Date.UTC(2026, 9, day));

function service(institutions: unknown[], organisations: unknown[]) {
  const institutionFind = jest.fn<(args: Record<string, unknown>) => Promise<unknown[]>>().mockResolvedValue(institutions);
  const organizationFind = jest.fn<(args: Record<string, unknown>) => Promise<unknown[]>>().mockResolvedValue(organisations);
  const prisma = {
    institution: { findMany: institutionFind },
    organization: { findMany: organizationFind },
  };
  return { svc: new PagesService(prisma as never), institutionFind, organizationFind };
}

describe('PagesService.list: the "Institutes & Labs" list', () => {
  it('mixes institutions and organisations, newest first, with only what a link needs', async () => {
    const { svc } = service(
      [{ slug: 'iisc', name: 'IISc', type: 'university', city: 'Bengaluru', verified: true, logoUrl: null, createdAt: at(10) }],
      [{ slug: 'acme', legalName: 'Acme Labs', orgType: 'startup', city: null, verified: false, logoUrl: null, createdAt: at(20) }],
    );
    const { pages } = await svc.list(6);
    expect(pages.map((p) => `${p.kind}:${p.slug}`)).toEqual(['organization:acme', 'institution:iisc']);
    expect(pages[0]).toEqual({ kind: 'organization', slug: 'acme', name: 'Acme Labs', type: 'startup', city: null, verified: false, logoUrl: null });
  });

  it('only asks for approved, undeleted pages that have an address', async () => {
    const { svc, institutionFind, organizationFind } = service([], []);
    await svc.list(6);
    for (const find of [institutionFind, organizationFind]) {
      expect((find.mock.calls[0][0] as { where: unknown }).where).toEqual({ status: 'approved', deletedAt: null, slug: { not: null } });
    }
  });

  it('caps the size and falls back to a small default', async () => {
    const { svc, institutionFind } = service([], []);
    await svc.list(10_000);
    expect((institutionFind.mock.calls[0][0] as { take: number }).take).toBe(PAGE_LIST_MAX);
    await svc.list(0);
    expect((institutionFind.mock.calls[1][0] as { take: number }).take).toBe(6);
  });

  it('cuts the mixed list to the size asked for', async () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ slug: `i${i}`, name: `I${i}`, type: 'college', city: null, verified: false, logoUrl: null, createdAt: at(i + 1) }));
    const { svc } = service(many, []);
    const { pages } = await svc.list(3);
    expect(pages.map((p) => p.slug)).toEqual(['i4', 'i3', 'i2']);
  });
});
