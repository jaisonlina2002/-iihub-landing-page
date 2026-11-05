import { ICON } from '@/components/app/icons';

/**
 * The one source of truth for organisation navigation.
 *
 * Two surfaces render it: the AppShell top bar / account menu uses the flat
 * `ORG_BAR_NAV` (the handful of links that fit on the bar), and the workspace
 * sidebar uses the grouped `ORG_NAV`. Keeping both shapes here is what stops
 * them drifting apart - a link added to one is a decision made in this file.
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
  team: 'Waiting on a product decision: organisations have one admin today.',
  documents: 'Waiting on the malware-scanning service: uploaded files cannot be opened yet.',
  posting: 'Posting as an organisation is not switched on yet.',
  applications: 'Applications are not part of I2HUB yet.',
  notifications: 'Notifications are not part of I2HUB yet.',
} as const;

/** The workspace sidebar: every destination, grouped. */
export const ORG_NAV: readonly OrgNavGroup[] = [
  {
    key: 'overview',
    label: 'Overview',
    items: [{ key: 'dashboard', label: 'Dashboard', icon: ICON.network, href: '/org/dashboard' }],
  },
  {
    key: 'organisation',
    label: 'Organisation',
    items: [
      { key: 'profile', label: 'Organisation profile', icon: ICON.edit, href: '/org/profile' },
      { key: 'verification', label: 'Verification status', icon: ICON.badge, href: '/org/verification' },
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
      { key: 'create', label: 'Create post', icon: ICON.plus, pending: ORG_PENDING.posting },
      { key: 'my-posts', label: 'My posts', icon: ICON.file, href: '/org/posts' },
      { key: 'drafts', label: 'Drafts', icon: ICON.edit, href: '/org/drafts' },
    ],
  },
  {
    key: 'applications',
    label: 'Applications & responses',
    items: [
      { key: 'received', label: 'Received applications', icon: ICON.download, pending: ORG_PENDING.applications },
      { key: 'sent', label: 'Sent applications', icon: ICON.upload, pending: ORG_PENDING.applications },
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

/** An item that also belongs on the AppShell top bar / account menu. */
export interface OrgBarItem {
  key: string;
  href: string;
  label: string;
  icon: string;
}

/** The short list that fits on the bar (top bar + account menu). */
export const ORG_BAR_NAV: readonly OrgBarItem[] = [
  { key: 'page', href: '/org/landing', label: 'My page', icon: ICON.home },
  { key: 'dashboard', href: '/org/dashboard', label: 'Dashboard', icon: ICON.network },
  { key: 'edit', href: '/org/profile-setup', label: 'Edit page', icon: ICON.edit },
];
