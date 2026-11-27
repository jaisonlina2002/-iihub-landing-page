'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import { signOutOrg } from '@/features/organization/api/orgProfile';
import { orgAccountMenu } from '@/features/organization/nav';
import { fetchCreditState } from '@/features/wallet/credits';

import { Wallet } from 'lucide-react';
import Glyph from '../ui/Glyph';
import { ICON } from '../ui/icons';
import BackButton from '../ui/BackButton';
import MessagesMenu from '../../features/messaging/components/MessagesMenu';
import NotificationBell from '../../features/notification/components/NotificationBell';
import ProfileDrawer from '../../features/profile/components/ProfileDrawer';
import ProfileEditor from '../../features/profile/components/ProfileEditor';
import { OPEN_PROFILE_EVENT } from '../../features/profile/components/profileEvents';
import PostButton from '../../features/post/components/PostButton';
import AlertsModalHost from '@/features/notification/components/custom-alerts/AlertsModalHost';
import SiteSearch from '../../features/search/components/SiteSearch';
import { useMe } from '../session/useMe';
import { useOrgSummary } from '@/features/organization/components/OrgFeedCards';
import { IdleSessionWarning } from '../session/IdleSessionWarning';
import { useSessionKeepAlive } from '../session/useSessionKeepAlive';
import UserMenu, { type UserMenuItem } from './UserMenu';

/**
 * The layout every screen after login shares, built from the Stitch home-feed
 * design: a tri-colour line, a navy bar (logo, search, the wallet, the bell,
 * "My account" and the person's photo) and a white strip of tabs under it. The
 * bar loads the photo and the credit balance itself, so it is the same on every
 * page (a page can still pass `credits` to show a value it already has).
 */

interface NavItem {
  key: string;
  href: string;
  label: string;
  /** SVG path for the tab-strip icon. */
  icon: string;
  /** Opens the profile side panel instead of going to a page. */
  panel?: boolean;
  /** Not in the top bar (it is in the tab strip only). */
  tabOnly?: boolean;
  /** Not in the tab strip (it is in the top bar only). */
  barOnly?: boolean;
}

/**
 * People have no row of links: every place is reachable exactly once. Home is
 * the logo, search is the field in the bar, a post comes from the feed's
 * composer and shortcuts, the wallet is the balance chip, and the profile and
 * settings are in the account menu.
 */
const PERSON_NAV: readonly NavItem[] = [];

const focusOnDark =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

export default function AppShell({
  children,
  variant = 'person',
  credits,
}: {
  children: ReactNode;
  variant?: 'person' | 'org';
  /** A balance the page already has; when left out the header loads it. */
  credits?: number | null;
}) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const isOrg = variant === 'org';
  // Neither people nor organisations have a row of links in the bar: an
  // organisation's management pages are in its account menu, like a person's.
  const NAV = PERSON_NAV;
  const [profileOpen, setProfileOpen] = useState(false);
  const { me } = useMe();
  const orgSummary = useOrgSummary(variant === 'org');
  const idle = useSessionKeepAlive(() => {
    void signOutEverywhere();
  });
  const [loadedCredits, setLoadedCredits] = useState<number | null>(null);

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

  const needsCredits = !isOrg && credits === undefined;
  useEffect(() => {
    if (!needsCredits) return;
    let cancelled = false;
    fetchCreditState().then((state) => {
      if (!cancelled) setLoadedCredits(state.status === 'ready' ? state.summary.balance : null);
    });
    return () => {
      cancelled = true;
    };
  }, [needsCredits]);

  const balance = credits !== undefined ? credits : loadedCredits;

  async function signOut() {
    // M2-6-17: the other tabs of this browser end with this one.
    idle.signOutEverywhere();
    await signOutOrg();
    router.replace(isOrg ? '/org/login' : '/login');
  }

  /**
   * M2-6-17: the idle sign-out. It ends the session here and in every other
   * tab of this browser, and sends the person to the sign-in page with the
   * page they were on, so signing in again brings them back to it.
   */
  async function signOutEverywhere() {
    idle.signOutEverywhere();
    await signOutOrg();
    const back = pathname && pathname !== '/' ? `&callbackUrl=${encodeURIComponent(pathname)}` : '';
    router.replace(isOrg ? '/org/login' : `/login?error=session_expired${back}`);
  }

  const onPage = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const isActive = (item: NavItem) => (item.panel ? profileOpen : onPage(item.href));

  const isHomePage =
    pathname === '/feed' ||
    pathname === '/org/dashboard' ||
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/org/login' ||
    pathname === '/signup' ||
    pathname === '/org/signup';

  // /create is a step-by-step flow with its own Back (previous step) and
  // Cancel; a second, page-level Back there would be ambiguous. /messages has
  // its own Back in the open thread and a fixed-height pane: a page-level Back
  // row pushes the composer below the viewport.
  const hasOwnBack =
    pathname === '/create' ||
    pathname.startsWith('/create/') ||
    pathname === '/messages' ||
    pathname.startsWith('/messages/');
  const showBackButton = !isOrg && !isHomePage && !hasOwnBack && pathname !== '';

  const barItems = NAV;

  /** A link, or the button that opens the profile panel. */
  const entry = (item: NavItem, className: string, icon: boolean) => {
    const body = (
      <>
        {icon ? <Glyph d={item.icon} className="h-[18px] w-[18px]" /> : null}
        <span>{item.label}</span>
      </>
    );
    return item.panel ? (
      <button key={item.key} type="button" onClick={() => setProfileOpen(true)} aria-haspopup="dialog" aria-expanded={profileOpen} className={`cursor-pointer ${className}`}>
        {body}
      </button>
    ) : (
      <Link key={item.key} href={item.href} aria-current={isActive(item) ? 'page' : undefined} className={className}>
        {body}
      </Link>
    );
  };

  const menuItems: UserMenuItem[] = isOrg
    ? [
        ...orgAccountMenu({ kind: orgSummary?.kind, slug: orgSummary?.slug }).flatMap((item) => [
          // Requests for the page's "on request" files (document access), just above settings.
          ...(item.key === 'settings'
            ? [{ key: 'document-requests', label: 'File requests', icon: ICON.file, href: '/document-requests', current: onPage('/document-requests') }]
            : []),
          {
            ...item,
            // Settings covers both its pages (account and security).
            current: onPage(item.key === 'settings' ? '/org/settings' : item.href),
          },
        ]),
      ]
    : [
        { key: 'profile', label: 'My profile', icon: ICON.user, onSelect: () => setProfileOpen(true) },
        { key: 'create', label: 'Create post', icon: ICON.plus, href: '/create', current: onPage('/create'), smallScreenOnly: true },
        { key: 'network', label: 'My network', icon: ICON.network, href: '/network', current: onPage('/network') },
        {
          key: 'applications',
          label: 'Application',
          icon: ICON.briefcase,
          href: '/applications',
          current: onPage('/applications'),
        },
        {
          key: 'institutions',
          label: 'My institutions',
          icon: ICON.academic,
          href: '/institutions',
          current: onPage('/institutions'),
        },
        { key: 'document-requests', label: 'File requests', icon: ICON.file, href: '/document-requests', current: onPage('/document-requests') },
        { key: 'settings', label: 'Settings & privacy', icon: ICON.sliders, href: '/settings', current: onPage('/settings') },
        {
          key: 'wallet',
          label: 'Wallet',
          icon: ICON.wallet,
          href: '/wallet',
          current: onPage('/wallet'),
          hint: balance === null ? undefined : `${balance} credit${balance === 1 ? '' : 's'}`,
          smallScreenOnly: true,
        },
      ];

  return (
    <div className="app-theme min-h-screen bg-[#F1F4F9]">
      <header className="sticky top-0 z-40">
        {/* The design's tri-colour line: saffron, white, green. */}
        <div aria-hidden="true" className="flex h-[3px] w-full">
          <div className="flex-1 bg-[#FF9933]" />
          <div className="flex-1 bg-white" />
          <div className="flex-1 bg-[#128807]" />
        </div>

        <div className="w-full border-b border-white/10 bg-gradient-to-r from-[#0F172A] to-[#1E1B4B] text-white shadow-[0_2px_12px_rgba(15,23,42,0.18)]">
          <div className="flex h-[60px] w-full items-center justify-between gap-2 px-3 sm:h-[76px] sm:gap-4 sm:px-6">
            {/* On a phone the logo takes the free space, so the search icon sits with the other icons on the right (from sm up the search field has its own space). */}
            <div className="flex h-full min-w-0 items-center gap-2 max-sm:flex-1 sm:gap-4">
              {/* The complete logo straight on the bar, in its light version (white lettering, saffron and green kept). */}
              <Link
                href="/feed"
                aria-label="I2HUB home"
                className={`flex h-full shrink-0 items-center rounded-lg py-2 ${focusOnDark}`}
              >
                <Image
                  src="/iihub-logo-light.png"
                  alt="I2HUB - Indian Innovators Hub"
                  width={151}
                  height={64}
                  priority
                  className="h-10 w-auto object-contain sm:h-full"
                />
              </Link>

              <nav aria-label="Main" className={`hidden items-center gap-1 lg:flex ${barItems.length === 0 ? "lg:hidden" : ""}`}>
                {barItems.map((item) =>
                  entry(
                    item,
                    `rounded-xl px-4 py-1.5 text-sm font-medium transition-colors ${focusOnDark} ${
                      isActive(item) ? 'bg-primary text-white' : 'text-[#dad7ff] hover:text-white'
                    }`,
                    false,
                  ),
                )}
              </nav>
            </div>

            <SiteSearch />

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
              {isOrg || balance === null ? null : (
                <Link
                  href="/wallet"
                  aria-label={`Wallet: ${balance} credit${balance === 1 ? '' : 's'}`}
                  aria-current={onPage('/wallet') ? 'page' : undefined}
                  className={`hidden items-center gap-1.5 rounded-full bg-white/10 px-4 py-1.5 text-xs font-semibold transition-colors hover:bg-white/20 sm:flex ${focusOnDark} ${onPage('/wallet') ? 'ring-1 ring-white/40' : ''}`}
                >
                  <Wallet className="h-4 w-4 text-[#FF9933]" strokeWidth={2} aria-hidden="true" />
                  <span>
                    Wallet: {balance} credit{balance === 1 ? '' : 's'}
                  </span>
                </Link>
              )}
              {isOrg ? null : (
                <div className="hidden sm:block">
                  <PostButton tone="saffron" size="md" />
                </div>
              )}
              <MessagesMenu />
              <NotificationBell />
              <UserMenu
                items={menuItems}
                signOut={signOut}
                avatarUrl={isOrg ? orgSummary?.logoUrl || undefined : me?.avatarUrl || undefined}
                name={isOrg ? orgSummary?.name || undefined : me?.username || undefined}
                caption={isOrg ? (orgSummary ? (orgSummary.kind === 'institution' ? 'Institute' : 'Organisation') : 'Signed in') : me?.location || 'Signed in'}
              />
            </div>
          </div>
        </div>

      </header>

      <main id="app-main" className="min-h-[calc(100vh-67px)] bg-[#F1F4F9]">
        {showBackButton && (
          <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
            <BackButton fallback="/feed" />
          </div>
        )}
        {children}
      </main>

      {profileOpen ? <ProfileDrawer onClose={() => setProfileOpen(false)} /> : null}
      {isOrg ? null : <ProfileEditor />}
      {isOrg ? null : <AlertsModalHost />}
      {idle.warning ? (
        <IdleSessionWarning onStaySignedIn={idle.staySignedIn} onSignOut={() => void signOutEverywhere()} />
      ) : null}
    </div>
  );
}
