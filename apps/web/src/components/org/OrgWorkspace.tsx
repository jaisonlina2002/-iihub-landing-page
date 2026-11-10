'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import Glyph from '@/components/app/Glyph';
import { ICON } from '@/components/app/icons';

/**
 * The organisation workspace: a grouped sidebar beside the page. It sits
 * inside <AppShell variant="org">, so the top bar - and every individual
 * user's screens, which use the person variant - stay exactly as they are.
 *
 * Only built pages are links. Everything else is listed, disabled, with a
 * "Pending" badge and the reason, so nothing pretends to work.
 */

export interface OrgNavItem {
  key: string;
  label: string;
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

const PENDING = {
  team: 'Waiting on a product decision: organisations have one admin today.',
  documents: 'Waiting on the malware-scanning service: uploaded files cannot be opened yet.',
  posting: 'Posting as an organisation is not switched on yet.',
  applications: 'Applications are not part of I2HUB yet.',
  notifications: 'Notifications are not part of I2HUB yet.',
} as const;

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
      // Everyone who linked their profile to this page (LinkedIn-style).
      { key: 'people', label: 'People', icon: ICON.user, href: '/org/people' },
      { key: 'documents', label: 'Organisation documents', icon: ICON.file, pending: PENDING.documents },
    ],
  },
  {
    key: 'team',
    label: 'Team management',
    items: [
      { key: 'members', label: 'Members', icon: ICON.user, pending: PENDING.team },
      { key: 'invitations', label: 'Invitations', icon: ICON.mail, pending: PENDING.team },
      { key: 'roles', label: 'Roles & permissions', icon: ICON.key, pending: PENDING.team },
    ],
  },
  {
    key: 'posts',
    label: 'Posts & activities',
    items: [
      { key: 'create', label: 'Create post', icon: ICON.plus, pending: PENDING.posting },
      { key: 'my-posts', label: 'My posts', icon: ICON.file, href: '/org/posts' },
      { key: 'drafts', label: 'Drafts', icon: ICON.edit, href: '/org/drafts' },
    ],
  },
  {
    key: 'applications',
    label: 'Applications & responses',
    items: [
      { key: 'received', label: 'Received applications', icon: ICON.download, pending: PENDING.applications },
      { key: 'sent', label: 'Sent applications', icon: ICON.upload, pending: PENDING.applications },
    ],
  },
  {
    key: 'communication',
    label: 'Communication',
    items: [{ key: 'notifications', label: 'Notifications', icon: ICON.bell, pending: PENDING.notifications }],
  },
  {
    key: 'settings',
    label: 'Settings',
    items: [
      { key: 'account', label: 'Account settings', icon: ICON.sliders, href: '/org/settings/account' },
      { key: 'security', label: 'Security settings', icon: ICON.shield, href: '/org/settings/security' },
      { key: 'preferences', label: 'Organisation preferences', icon: ICON.globe, pending: PENDING.notifications },
    ],
  },
];

const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

function NavGroups({ pathname, idPrefix }: { pathname: string; idPrefix: string }) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const isCurrent = (href?: string) => Boolean(href) && (pathname === href || pathname.startsWith(`${href}/`));

  return (
    <div className="space-y-4">
      {ORG_NAV.map((group) => {
        const open = !closed[group.key];
        const listId = `${idPrefix}-${group.key}`;
        return (
          <div key={group.key}>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={listId}
              onClick={() => setClosed((c) => ({ ...c, [group.key]: open }))}
              className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-500 hover:text-slate-800 ${focus}`}
            >
              {group.label}
              <span aria-hidden="true" className={`transition-transform ${open ? 'rotate-90' : ''}`}>
                ›
              </span>
            </button>
            {open ? (
              <ul id={listId} className="mt-1 space-y-0.5">
                {group.items.map((item) => {
                  const current = isCurrent(item.href);
                  const body = (
                    <>
                      <Glyph d={item.icon} className="h-[18px] w-[18px] shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    </>
                  );
                  return (
                    <li key={item.key}>
                      {item.href ? (
                        <Link
                          href={item.href}
                          aria-current={current ? 'page' : undefined}
                          className={`flex min-h-[40px] items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors ${focus} ${
                            current
                              ? 'bg-indigo-50 text-indigo-800 ring-1 ring-inset ring-indigo-100'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {body}
                        </Link>
                      ) : (
                        <span
                          aria-disabled="true"
                          title={item.pending}
                          className="flex min-h-[40px] cursor-not-allowed items-center gap-2.5 rounded-lg px-2.5 text-sm text-slate-400"
                        >
                          {body}
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            Pending
                          </span>
                          <span className="sr-only">: {item.pending}</span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** Sidebar on wide screens; a "Dashboard menu" toggle above the page on narrow ones. */
export default function OrgWorkspace({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6 sm:px-6">
      <nav
        aria-label="Organisation dashboard"
        className="sticky top-[88px] hidden max-h-[calc(100vh-110px)] w-64 shrink-0 self-start overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:block"
      >
        <NavGroups pathname={pathname} idPrefix="org-nav" />
      </nav>

      <div className="min-w-0 flex-1 space-y-6">
        <div className="lg:hidden">
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls="org-nav-mobile"
            onClick={() => setMenuOpen((open) => !open)}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 ${focus}`}
          >
            <Glyph d={menuOpen ? ICON.x : ICON.sliders} className="h-[18px] w-[18px]" />
            Dashboard menu
          </button>
          {menuOpen ? (
            <nav
              id="org-nav-mobile"
              aria-label="Organisation dashboard (mobile)"
              className="mt-3 rounded-2xl border border-slate-200/80 bg-white p-3"
            >
              <NavGroups pathname={pathname} idPrefix="org-nav-m" />
            </nav>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  );
}
