import { ICON } from '@/shared/ui/icons';
import type { OrgKind } from '@/features/organization/kind';

/**
 * The one source of truth for organisation navigation.
 *
 * Two surfaces render it: the AppShell top bar / account menu uses the flat
 * `ORG_BAR_NAV` (the handful of links that fit on the bar), and the workspace
 * sidebar uses `orgNavFor(kind)` — the same grouped list for both kinds, with
 * an institution getting its own labels and an Academic group. Keeping both
 * shapes here is what stops them drifting apart - a link added to one is a
 * decision made in this file.
 *
 * Only built pages carry an `href`. Everything else lists a `pending` reason
 * so nothing pretends to work.
 */

export interface OrgNavItem {
  key: string;
  label: string;
  /** SVG path for the icon. */
  icon: string;
  /** A built page. Left out for pending items. */
  href?: string;
  /** Why the item is not available yet (shown for pending items). */
  pending?: string;
}

export interface OrgNavGroup {
  key: string;
  label: string;
  items: OrgNavItem[];
}

export const ORG_PENDING = {
  team: 'Each organisation has one admin for now. Adding teammates is coming soon.',
  documents: 'Organisation documents are coming soon.',
  notifications: 'Notifications are not part of I2HUB yet.',
} as const;

/** The shared sidebar, used as-is for organisations (companies, NGOs, ...). */
const BASE_NAV: readonly OrgNavGroup[] = [
  {
    key: 'overview',
    label: 'Overview',
    items: [
      { key: 'dashboard', label: 'Dashboard', icon: ICON.network, href: '/org/dashboard' },
      // The organisation's own published posts (all types). The community feed
      // stays one click away: the I2HUB logo in the top bar opens /feed.
      { key: 'our-posts', label: 'Our posts', icon: ICON.file, href: '/org/posts' },
    ],
  },
  {
    key: 'organisation',
    label: 'Organisation',
    items: [
      { key: 'profile', label: 'Organisation profile', icon: ICON.edit, href: '/org/profile' },
      { key: 'verification', label: 'Verification status', icon: ICON.badge, href: '/org/verification' },
      // Everyone who linked their profile to this page (LinkedIn-style).
      { key: 'people', label: 'People', icon: ICON.user, href: '/org/people' },
      { key: 'documents', label: 'Organisation documents', icon: ICON.file, pending: ORG_PENDING.documents },
    ],
  },
  {
    key: 'team',
    label: 'Team management',
    items: [
      { key: 'members', label: 'Members', icon: ICON.user, pending: ORG_PENDING.team },
      { key: 'invitations', label: 'Invitations', icon: ICON.mail, pending: ORG_PENDING.team },
      { key: 'roles', label: 'Roles & permissions', icon: ICON.key, pending: ORG_PENDING.team },
    ],
  },
  {
    key: 'posts',
    label: 'Posts & activities',
    items: [
      { key: 'create', label: 'Create post', icon: ICON.plus, href: '/create' },
      { key: 'drafts', label: 'Drafts', icon: ICON.edit, href: '/org/drafts' },
    ],
  },
  {
    key: 'applications',
    label: 'Applications',
    items: [
      { key: 'applications', label: 'Applications', icon: ICON.briefcase, href: '/org/applications' },
    ],
  },
  {
    key: 'communication',
    label: 'Communication',
    items: [{ key: 'notifications', label: 'Notifications', icon: ICON.bell, pending: ORG_PENDING.notifications }],
  },
  {
    key: 'settings',
    label: 'Settings',
    items: [
      { key: 'account', label: 'Account settings', icon: ICON.sliders, href: '/org/settings/account' },
      { key: 'security', label: 'Security settings', icon: ICON.shield, href: '/org/settings/security' },
      { key: 'preferences', label: 'Organisation preferences', icon: ICON.globe, pending: ORG_PENDING.notifications },
    ],
  },
];

/**
 * The institution workspace's own sidebar (Institution Workspace plan, step 2):
 *
 *   Overview · Profile (with Departments and Courses) · Students · Posts ·
 *   Opportunities · Settings
 *
 * Same pages as an organisation underneath - one dashboard, one composer, one
 * applications inbox - grouped the way a college works. Team management and
 * the notifications preference stay off an institution's sidebar until they
 * are built; nothing pending clutters it.
 */
const INSTITUTION_NAV: readonly OrgNavGroup[] = [
  {
    key: 'overview',
    label: 'Overview',
    items: [
      { key: 'dashboard', label: 'Dashboard', icon: ICON.network, href: '/org/dashboard' },
      { key: 'feed', label: 'Feed', icon: ICON.chat, href: '/feed' },
    ],
  },
  {
    key: 'profile',
    label: 'Profile',
    items: [
      { key: 'profile', label: 'Institution profile', icon: ICON.edit, href: '/org/profile' },
      // One home for both: departments as cards, each opening its courses (UG / PG / Doctorate).
      { key: 'departments', label: 'Departments & courses', icon: ICON.database, href: '/org/departments' },
      { key: 'verification', label: 'Verification status', icon: ICON.badge, href: '/org/verification' },
      { key: 'documents', label: 'Institution documents', icon: ICON.file, pending: ORG_PENDING.documents },
    ],
  },
  {
    key: 'students',
    label: 'Students',
    items: [
      // Confirmed associations (both sides agreed), requests and invites.
      { key: 'students', label: 'Students', icon: ICON.academic, href: '/org/students' },
      // Everyone who names the institution on their profile (self-declared).
      { key: 'people', label: 'Profile links', icon: ICON.user, href: '/org/people' },
    ],
  },
  {
    key: 'posts',
    label: 'Posts',
    items: [
      { key: 'create', label: 'Create post', icon: ICON.plus, href: '/create' },
      { key: 'my-posts', label: 'My posts', icon: ICON.file, href: '/org/posts' },
      { key: 'drafts', label: 'Drafts', icon: ICON.edit, href: '/org/drafts' },
    ],
  },
  {
    key: 'opportunities',
    label: 'Opportunities',
    items: [
      { key: 'applications', label: 'Applications', icon: ICON.briefcase, href: '/org/applications' },
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    items: [
      { key: 'account', label: 'Account settings', icon: ICON.sliders, href: '/org/settings/account' },
      { key: 'security', label: 'Security settings', icon: ICON.shield, href: '/org/settings/security' },
    ],
  },
];

/** The sidebar for one kind of account; an unknown kind reads as the shared one. */
export function orgNavFor(kind?: OrgKind): readonly OrgNavGroup[] {
  return kind === 'institution' ? INSTITUTION_NAV : BASE_NAV;
}

/** The generic sidebar (also what an unauthenticated render shows). */
export const ORG_NAV: readonly OrgNavGroup[] = orgNavFor();

/** One organisation entry in the header's account menu. */
export interface OrgMenuItem {
  key: string;
  href: string;
  label: string;
  icon: string;
  /** Starts a new group in the menu (a divider above it). */
  groupStart?: boolean;
}

/**
 * The organisation entries of the header's account menu - the one place an
 * organisation reaches its management pages from, like a person's own menu.
 * The header itself carries no organisation buttons; the home feed (/feed)
 * stays the landing page and the logo goes there.
 *
 *   Dashboard, View page, Edit page | Settings | (Sign out, added by the menu)
 *
 * "Manage team" is not listed: team management is still a preview without a
 * backend, and the menu only offers destinations that work. Add it here when
 * it does.
 */
export function orgAccountMenu(page: { kind?: OrgKind | null; slug?: string | null }): readonly OrgMenuItem[] {
  const noun = page.kind === 'institution' ? 'institution' : 'organisation';
  const Noun = page.kind === 'institution' ? 'Institution' : 'Organisation';
  // The public page needs the page's address; until it is known (or if there
  // is none yet), the admin's own view of the page stands in.
  const publicPage = page.slug
    ? `/${page.kind === 'institution' ? 'institution' : 'company'}/${page.slug}`
    : '/org/landing';
  return [
    { key: 'dashboard', href: '/org/dashboard', label: `${Noun} dashboard`, icon: ICON.network },
    { key: 'view-page', href: publicPage, label: `View ${noun} page`, icon: ICON.eye },
    { key: 'edit-page', href: '/org/profile-setup', label: `Edit ${noun} page`, icon: ICON.edit },
    { key: 'settings', href: '/org/settings/account', label: `${Noun} settings`, icon: ICON.sliders, groupStart: true },
  ];
}
