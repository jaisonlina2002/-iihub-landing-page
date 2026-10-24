'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

import { signOutOrg } from '@/lib/api/orgProfile';

/**
 * The layout every screen after login shares: the prototype's deep navy top
 * bar with the main navigation, and a bottom bar on phones. Everything inside
 * `.app-theme` picks up the prototype palette (see globals.css).
 */

const HOME_ICON = 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10';

/** People get a feed and a personal profile. */
const PERSON_NAV = [
  { href: '/home', label: 'Home', icon: HOME_ICON },
  { href: '/create', label: 'Create post', icon: 'M12 5v14M5 12h14' },
  { href: '/profile-setup', label: 'My profile', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1' },
] as const;

/** Organisations and institutes manage a page instead. */
const ORG_NAV = [
  { href: '/org/landing', label: 'My page', icon: HOME_ICON },
  { href: '/org/profile-setup', label: 'Edit page', icon: 'M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4' },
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
      <header className="sticky top-0 z-40 bg-slate-900 text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href={isOrg ? '/org/landing' : '/home'} aria-label="I2HUB home" className={`shrink-0 rounded-lg bg-white px-2.5 py-1 ${focus}`}>
            <Image src="/iihub-logo.png" alt="I2HUB" width={900} height={387} className="h-8 w-auto" priority />
          </Link>

          <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className={`relative flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors ${focus} ${
                  isActive(item.href) ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Glyph d={item.icon} className="h-4 w-4" />
                {item.label}
                {isActive(item.href) ? (
                  <span aria-hidden="true" className="absolute inset-x-4 -bottom-px h-0.5 rounded-full bg-[#FF9933]" />
                ) : null}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-1 text-sm font-semibold">
            {isOrg ? null : (
              <Link
                href="/account"
                aria-current={isActive('/account') ? 'page' : undefined}
                className={`flex min-h-[44px] items-center rounded-xl px-3 transition-colors ${focus} ${
                  isActive('/account') ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                My account
              </Link>
            )}
            <button
              type="button"
              onClick={signOut}
              className={`flex min-h-[44px] cursor-pointer items-center rounded-xl px-3 text-slate-300 transition-colors hover:bg-white/5 hover:text-white ${focus}`}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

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
            className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              isActive(item.href) ? 'text-slate-900' : 'text-slate-500'
            }`}
          >
            <Glyph d={item.icon} />
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
