'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import Glyph from '@/shared/ui/Glyph';
import { ICON } from '@/shared/ui/icons';
import BackButton from '@/shared/ui/BackButton';
import { orgNavFor, type OrgNavGroup } from '@/features/organization/nav';

import { useOrgKind } from './org-session';

/**
 * The organisation workspace: a grouped sidebar beside the page. It sits
 * inside <AppShell variant="org">, so the top bar - and every individual
 * user's screens, which use the person variant - stay exactly as they are.
 *
 * The nav itself lives in lib/org/nav.ts (shared with the AppShell bar);
 * this file only renders it. Only built pages are links. Everything else is
 * listed, disabled, with a "Pending" badge and the reason, so nothing
 * pretends to work.
 */

const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

function NavGroups({
  pathname,
  idPrefix,
  groups,
}: {
  pathname: string;
  idPrefix: string;
  groups: readonly OrgNavGroup[];
}) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const isCurrent = (href?: string) => Boolean(href) && (pathname === href || pathname.startsWith(`${href}/`));

  return (
    <div className="space-y-4">
      {groups.map((group) => {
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
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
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
  /** Kind-branded nav for institutions; the shared one for everyone else. */
  const groups = orgNavFor(useOrgKind());

  return (
    <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6 sm:px-6">
      <nav
        aria-label="Organisation dashboard"
        className="sticky top-[88px] hidden max-h-[calc(100vh-110px)] w-64 shrink-0 self-start overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:block"
      >
        <NavGroups pathname={pathname} idPrefix="org-nav" groups={groups} />
      </nav>

      <div className="min-w-0 flex-1 space-y-6">
        {pathname !== '/org/dashboard' && (
          <div>
            <BackButton fallback="/org/dashboard" />
          </div>
        )}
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
              <NavGroups pathname={pathname} idPrefix="org-nav-m" groups={groups} />
            </nav>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  );
}
