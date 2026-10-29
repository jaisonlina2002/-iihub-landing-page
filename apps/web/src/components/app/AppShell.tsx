'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import { signOutOrg } from '@/lib/api/orgProfile';

import ProfilePanel from './ProfilePanel';

/**
 * The layout every screen after login shares, built like the Indian Innovators
 * Hub prototype: a deep navy header with a saffron, white and green line on top,
 * then a strip of tabs with coloured icons, and a bottom bar on phones.
 * Everything inside `.app-theme` picks up the prototype palette (globals.css).
 */

/** Any screen can ask the shell to open the profile panel with this window event. */
export const OPEN_PROFILE_EVENT = 'iihub:open-profile';

interface NavItem {
  href: string;
  label: string;
  icon: string;
  tone: string;
  /** Opens the profile side panel instead of going to a page. */
  panel?: boolean;
}

const HOME_ICON = 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10';

/** People get a feed and a personal profile. */
const PERSON_NAV: readonly NavItem[] = [
  { href: '/home', label: 'Home', icon: HOME_ICON, tone: 'text-indigo-500' },
  { href: '/create', label: 'Create post', icon: 'M12 5v14M5 12h14', tone: 'text-amber-500' },
  // Not a page: it opens the profile side panel, as in the prototype.
  { href: '/profile', label: 'My profile', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1', tone: 'text-emerald-500', panel: true },
]; 

/** Organisations and institutes manage a page instead. */
const ORG_NAV: readonly NavItem[] = [
  { href: '/org/landing', label: 'My page', icon: HOME_ICON, tone: 'text-indigo-500' },
  { href: '/org/dashboard', label: 'Dashboard', icon: 'M4 13h6V4H4v9zm0 7h6v-5H4v5zm10 0h6V11h-6v9zm0-16v5h6V4h-6z', tone: 'text-emerald-500' },
  { href: '/org/profile-setup', label: 'Edit page', icon: 'M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4', tone: 'text-amber-500' },
];

function Glyph({ d, className = 'h-5 w-5' }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF9933]';

export default function AppShell({
  children,
  variant = 'person',
  credits = null,
}: {
  children: ReactNode;
  variant?: 'person' | 'org';
  /** Balance for the header wallet chip; the screen that already has it passes it in. */
  credits?: number | null;
}) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const isOrg = variant === 'org';
  const NAV = isOrg ? ORG_NAV : PERSON_NAV;
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    const open = () => setProfileOpen(true);
    window.addEventListener(OPEN_PROFILE_EVENT, open);
    return () => window.removeEventListener(OPEN_PROFILE_EVENT, open);
  }, []);

  useEffect(() => {
    if (!profileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setProfileOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [profileOpen]);

  async function signOut() {
    await signOutOrg();
    router.push(isOrg ? '/org/login' : '/login');
  }

  const isActive = (item: NavItem) =>
    item.panel ? profileOpen : pathname === item.href || pathname.startsWith(`${item.href}/`);

  return (
    <div className="app-theme min-h-screen pb-20 md:pb-0">
      <div className="sticky top-0 z-40">
        {/* The prototype's saffron, white and green line. */}
        <div aria-hidden="true" className="h-[3px] bg-gradient-to-r from-[#FF9933] via-white to-[#128807]" />
        <header className="bg-gradient-to-r from-[#0F172A] via-[#1E1B4B] to-[#0F172A] text-white">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <Link href={isOrg ? '/org/landing' : '/home'} aria-label="I2HUB home" className={`flex shrink-0 items-center gap-3 rounded-lg ${focus}`}>
              {/* The orange I2HUB mark from the official logo (transparent, so it sits straight on the navy header). */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/iihub-wordmark.png" alt="I2HUB" className="h-8 w-auto" />
            </Link>

            <div className="flex items-center gap-2 text-sm font-semibold">
              {isOrg || credits === null ? null : (
                <span className="hidden items-center rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 font-mono text-[11px] text-slate-200 sm:flex">
                  Wallet: <span className="ml-1 font-bold text-[#FF9933]">{credits} credit{credits === 1 ? '' : 's'}</span>
                </span>
              )}
              {isOrg ? null : (
                <Link
                  href="/create"
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF9933] to-amber-600 px-3.5 text-xs font-bold text-white shadow-md transition hover:brightness-110 ${focus}`}
                >
                  <Glyph d="M12 5v14M5 12h14" className="h-3.5 w-3.5" /> Post
                </Link>
              )}
              {isOrg ? null : (
                <Link
                  href="/account"
                  aria-current={pathname === '/account' || pathname.startsWith('/account/') ? 'page' : undefined}
                  className={`flex min-h-[40px] items-center rounded-xl px-3 text-xs transition-colors ${focus} ${
                    pathname === '/account' || pathname.startsWith('/account/') ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  My account
                </Link>
              )}
              <button
                type="button"
                onClick={signOut}
                className={`flex min-h-[40px] cursor-pointer items-center rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs text-slate-200 transition-colors hover:bg-slate-700 ${focus}`}
              >
                Sign out
              </button>
              {isOrg ? null : (
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  aria-label="Open profile panel"
                  aria-haspopup="dialog"
                  className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-slate-200 transition-colors hover:bg-slate-700 ${focus}`}
                >
                  <Glyph d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </header>

        <nav aria-label="Main" className="hidden border-b border-slate-200 bg-white shadow-sm md:block">
          <div className="mx-auto flex max-w-6xl items-center gap-1 px-4 py-1.5 sm:px-6">
            {NAV.map((item) => {
              const cls = `flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-sm font-bold transition-colors ${focus} ${
                isActive(item) ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`;
              const body = (
                <>
                  <Glyph d={item.icon} className={`h-4 w-4 ${item.tone}`} />
                  {item.label}
                </>
              );
              return item.panel ? (
                <button key={item.href} type="button" onClick={() => setProfileOpen(true)} aria-haspopup="dialog" aria-expanded={profileOpen} className={`cursor-pointer ${cls}`}>
                  {body}
                </button>
              ) : (
                <Link key={item.href} href={item.href} aria-current={isActive(item) ? 'page' : undefined} className={cls}>
                  {body}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>

      <main id="app-main">{children}</main>

      {/* The prototype's profile side panel: opens from the header, closes on Esc, the X or a click outside. */}
      {profileOpen ? (
        <>
          <div aria-hidden="true" onClick={() => setProfileOpen(false)} className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-sm" />
          <aside
            role="dialog"
            aria-label="My Profile"
            className="app-drawer-in fixed left-0 top-0 z-[70] flex h-full w-80 max-w-[85vw] flex-col gap-4 overflow-y-auto bg-slate-50 p-4 shadow-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <div className="flex items-center justify-between pb-1">
              <span className="flex items-center gap-1.5 text-sm font-black text-[#0F172A]">
                <svg viewBox="0 0 24 24" className="h-4 w-4 text-indigo-600" fill="currentColor" aria-hidden="true">
                  <path d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm6 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zm-4 9h8v-.5A3.5 3.5 0 0 0 12.5 12h-1A3.5 3.5 0 0 0 8 15.5V16z" />
                </svg>
                My Profile
              </span>
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                aria-label="Close profile panel"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-all hover:bg-slate-200 hover:text-slate-600"
              >
                <Glyph d="M6 6l12 12M18 6L6 18" className="h-4 w-4" />
              </button>
            </div>
            <ProfilePanel />
          </aside>
        </>
      ) : null}

      <nav
        aria-label="Main (phone)"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {NAV.map((item) => {
          const cls = `flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
            isActive(item) ? 'text-indigo-700' : 'text-slate-500'
          }`;
          const body = (
            <>
              <Glyph d={item.icon} className={`h-5 w-5 ${isActive(item) ? 'text-indigo-600' : item.tone}`} />
              {item.label}
            </>
          );
          return item.panel ? (
            <button key={item.href} type="button" onClick={() => setProfileOpen(true)} aria-haspopup="dialog" className={`cursor-pointer ${cls}`}>
              {body}
            </button>
          ) : (
            <Link key={item.href} href={item.href} aria-current={isActive(item) ? 'page' : undefined} className={cls}>
              {body}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
