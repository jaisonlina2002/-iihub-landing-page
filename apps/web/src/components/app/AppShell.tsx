'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

import { signOutOrg } from '@/lib/api/orgProfile';

/**
 * The layout every screen after login shares, built like the Indian Innovators
 * Hub prototype: a deep navy header with a saffron, white and green line on top,
 * then a strip of tabs with coloured icons, and a bottom bar on phones.
 * Everything inside `.app-theme` picks up the prototype palette (globals.css).
 */

const HOME_ICON = 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10';

/** People get a feed and a personal profile. */
const PERSON_NAV = [
  { href: '/home', label: 'Home', icon: HOME_ICON, tone: 'text-indigo-500' },
  { href: '/create', label: 'Create post', icon: 'M12 5v14M5 12h14', tone: 'text-amber-500' },
  { href: '/profile-setup', label: 'My profile', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1', tone: 'text-emerald-500' },
] as const;

/** Organisations and institutes manage a page instead. */
const ORG_NAV = [
  { href: '/org/landing', label: 'My page', icon: HOME_ICON, tone: 'text-indigo-500' },
  { href: '/org/dashboard', label: 'Dashboard', icon: 'M4 13h6V4H4v9zm0 7h6v-5H4v5zm10 0h6V11h-6v9zm0-16v5h6V4h-6z', tone: 'text-emerald-500' },
  { href: '/org/profile-setup', label: 'Edit page', icon: 'M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4', tone: 'text-amber-500' },
] as const;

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
}: {
  children: ReactNode;
  variant?: 'person' | 'org';
}) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const isOrg = variant === 'org';
  const NAV = isOrg ? ORG_NAV : PERSON_NAV;

  async function signOut() {
    await signOutOrg();
    router.push(isOrg ? '/org/login' : '/login');
  }

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="app-theme min-h-screen pb-20 md:pb-0">
      <div className="sticky top-0 z-40">
        {/* The prototype's saffron, white and green line. */}
        <div aria-hidden="true" className="h-[3px] bg-gradient-to-r from-[#FF9933] via-white to-[#128807]" />
        <header className="bg-gradient-to-r from-[#0F172A] via-[#1E1B4B] to-[#0F172A] text-white">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <Link href={isOrg ? '/org/landing' : '/home'} aria-label="I2HUB home" className={`shrink-0 rounded-lg bg-white px-2.5 py-1 ${focus}`}>
              <Image src="/iihub-logo.png" alt="I2HUB" width={900} height={387} className="h-8 w-auto" priority />
            </Link>

            <div className="flex items-center gap-2 text-sm font-semibold">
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
                  aria-current={isActive('/account') ? 'page' : undefined}
                  className={`flex min-h-[40px] items-center rounded-xl px-3 text-xs transition-colors ${focus} ${
                    isActive('/account') ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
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
            </div>
          </div>
        </header>

        <nav aria-label="Main" className="hidden border-b border-slate-200 bg-white shadow-sm md:block">
          <div className="mx-auto flex max-w-6xl items-center gap-1 px-4 py-1.5 sm:px-6">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className={`flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-sm font-bold transition-colors ${focus} ${
                  isActive(item.href) ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Glyph d={item.icon} className={`h-4 w-4 ${item.tone}`} />
                {item.label}
              </Link>
            ))}
          </div>
        </nav>
      </div>

      <main id="app-main">{children}</main>

      <nav
        aria-label="Main (phone)"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive(item.href) ? 'page' : undefined}
            className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
              isActive(item.href) ? 'text-indigo-700' : 'text-slate-500'
            }`}
          >
            <Glyph d={item.icon} className={`h-5 w-5 ${isActive(item.href) ? 'text-indigo-600' : item.tone}`} />
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
