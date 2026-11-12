import { ORG_BAR_NAV, ORG_NAV, ORG_PENDING, orgNavFor } from './nav';
import type { OrgKind } from '@/lib/org/kind';

const itemsOf = (kind?: OrgKind) => orgNavFor(kind).flatMap((group) => group.items);
const hrefsOf = (kind?: OrgKind) =>
  itemsOf(kind)
    .flatMap((item) => (item.href ? [item.href] : []));

/** The pages the workspace sidebar can actually open, in sidebar order. */
const BUILT_PAGES = [
  '/org/dashboard',
  '/org/feed',
  '/org/profile',
  '/org/verification',
  '/org/people',
  '/create',
  '/org/posts',
  '/org/drafts',
  '/org/applications',
  '/org/settings/account',
  '/org/settings/security',
];

describe('orgNavFor', () => {
  it('links exactly the built pages, in sidebar order, for organisations', () => {
    expect(hrefsOf('organization')).toEqual(BUILT_PAGES);
  });

  it('is the shared sidebar whenever the kind is not an institution', () => {
    expect(orgNavFor()).toBe(ORG_NAV);
    expect(orgNavFor('organization')).toBe(ORG_NAV);
    expect(orgNavFor(undefined)).toBe(ORG_NAV);
  });

  it('builds the same core pages for an institution as for an organisation', () => {
    // The Academic group sits right after the profile pages, for institutions only.
    expect(hrefsOf('institution')).toEqual([
      ...BUILT_PAGES.slice(0, 5),
      '/org/departments',
      '/org/courses',
      ...BUILT_PAGES.slice(5),
    ]);
  });

  it('gives an institution its own labels and an Academic group after Institution', () => {
    const nav = orgNavFor('institution');
    const labels = itemsOf('institution').map((item) => item.label);

    expect(labels).toContain('Institution profile');
    expect(labels).toContain('Institution documents');
    expect(labels).toContain('Institution preferences');
    expect(labels).not.toContain('Organisation profile');
    expect(labels).not.toContain('Organisation documents');

    const keys = nav.map((group) => group.key);
    expect(keys).toContain('academic');
    expect(keys.indexOf('academic')).toBe(keys.indexOf('organisation') + 1);

    const academic = nav.find((group) => group.key === 'academic');
    expect(academic?.items.map((item) => item.label)).toEqual(['Departments', 'Courses & programmes']);
  });

  it('never offers a destination that is neither built nor honestly pending', () => {
    for (const kind of [undefined, 'organization', 'institution'] as const) {
      for (const item of itemsOf(kind)) {
        expect(typeof item.label).toBe('string');
        expect(Boolean(item.href) !== Boolean(item.pending)).toBe(true);
        if (item.pending) expect(item.pending.length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps the pending reasons in one place', () => {
    const pending = itemsOf('institution')
      .flatMap((item) => (item.pending ? [item.pending] : []))
      .filter((reason, index, all) => all.indexOf(reason) === index);
    for (const reason of pending) {
      expect(Object.values(ORG_PENDING)).toContain(reason);
    }
  });

  it('offers exactly the four links that fit on the top bar', () => {
    expect(ORG_BAR_NAV.map((item) => item.href)).toEqual([
      '/org/feed',
      '/org/landing',
      '/org/dashboard',
      '/org/profile-setup',
    ]);
  });
});
