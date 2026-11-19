import { ORG_NAV, ORG_PENDING, orgAccountMenu, orgNavFor } from './nav';
import type { OrgKind } from '@/lib/org/kind';

const itemsOf = (kind?: OrgKind) => orgNavFor(kind).flatMap((group) => group.items);
const hrefsOf = (kind?: OrgKind) =>
  itemsOf(kind)
    .flatMap((item) => (item.href ? [item.href] : []));

/** The pages the workspace sidebar can actually open, in sidebar order. */
const BUILT_PAGES = [
  '/org/dashboard',
  '/org/posts',
  '/org/profile',
  '/org/verification',
  '/org/people',
  '/create',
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

  it('gives an institution its own sidebar: Overview, Profile, Students, Posts, Opportunities, Settings', () => {
    const nav = orgNavFor('institution');
    expect(nav.map((group) => group.label)).toEqual([
      'Overview',
      'Profile',
      'Students',
      'Posts',
      'Opportunities',
      'Settings',
    ]);
    expect(hrefsOf('institution')).toEqual([
      '/org/dashboard',
      '/feed',
      '/org/profile',
      '/org/departments',
      '/org/courses',
      '/org/verification',
      '/org/students',
      '/org/people',
      '/create',
      '/org/posts',
      '/org/drafts',
      '/org/applications',
      '/org/settings/account',
      '/org/settings/security',
    ]);
  });

  it('keeps Departments and Courses under the institution profile, with institution wording', () => {
    const profile = orgNavFor('institution').find((group) => group.key === 'profile');
    expect(profile?.items.map((item) => item.label)).toEqual([
      'Institution profile',
      'Departments',
      'Courses & programmes',
      'Verification status',
      'Institution documents',
    ]);
    const labels = itemsOf('institution').map((item) => item.label);
    expect(labels).not.toContain('Organisation profile');
    expect(labels).toContain('Students');
    expect(labels).toContain('Profile links');
  });

  it('gives an organisation Our posts in place of Feed, with no second My posts', () => {
    const items = itemsOf('organization');
    const overview = orgNavFor('organization').find((group) => group.key === 'overview');
    expect(overview?.items.map((item) => item.label)).toEqual(['Dashboard', 'Our posts']);
    expect(items.filter((item) => item.href === '/org/posts')).toHaveLength(1);
    expect(items.map((item) => item.label)).not.toContain('Feed');
    expect(items.map((item) => item.label)).not.toContain('My posts');
    const posts = orgNavFor('organization').find((group) => group.key === 'posts');
    expect(posts?.items.map((item) => item.label)).toEqual(['Create post', 'Drafts']);
  });

  it('leaves the institution sidebar with Feed and My posts', () => {
    const labels = itemsOf('institution').map((item) => item.label);
    expect(labels).toContain('Feed');
    expect(labels).toContain('My posts');
    expect(labels).not.toContain('Our posts');
  });

  it('leaves the organisation sidebar exactly as it was', () => {
    const labels = orgNavFor('organization').map((group) => group.label);
    expect(labels).toContain('Organisation');
    expect(labels).not.toContain('Students');
    expect(itemsOf('organization').some((item) => item.href === '/org/departments')).toBe(false);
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

  it('puts the organisation entries in the account menu, in order, settings in its own group', () => {
    const menu = orgAccountMenu({ kind: 'organization', slug: 'acme-labs' });
    expect(menu.map((item) => [item.label, item.href])).toEqual([
      ['Organisation dashboard', '/org/dashboard'],
      ['View organisation page', '/company/acme-labs'],
      ['Edit organisation page', '/org/profile-setup'],
      ['Organisation settings', '/org/settings/account'],
    ]);
    expect(menu.map((item) => item.groupStart === true)).toEqual([false, false, false, true]);
  });

  it('names an institution as one, with its own public address', () => {
    const menu = orgAccountMenu({ kind: 'institution', slug: 'greenfield-college' });
    expect(menu.map((item) => item.label)).toEqual([
      'Institution dashboard',
      'View institution page',
      'Edit institution page',
      'Institution settings',
    ]);
    expect(menu[1].href).toBe('/institution/greenfield-college');
  });

  it('falls back to the admin view of the page while its address is unknown', () => {
    expect(orgAccountMenu({ kind: 'organization', slug: null })[1].href).toBe('/org/landing');
  });

  it('offers no team management until it works', () => {
    expect(orgAccountMenu({ kind: 'organization', slug: 'x' }).some((item) => /team/i.test(item.label))).toBe(false);
  });
});
