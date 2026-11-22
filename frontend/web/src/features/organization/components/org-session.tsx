'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { apiClient, isApiError } from '@/shared/api-client/client';
import { isOrgKind, type OrgKind } from '@/features/organization/kind';

/**
 * One session guard for every /org/* screen.
 *
 * The workspace pages each fetch their own data and render their own error
 * cards; this provider sits above them and answers one question early: is
 * this session an organisation session at all? A signed-out visitor is sent
 * to the organisation door, and a signed-in individual is sent back to their
 * own feed - the web equivalent of the backend's WRONG_PORTAL 403. It also
 * publishes the account kind (`organization` | `institution`) so the sidebar
 * and dashboard can brand themselves without each page re-deriving it.
 *
 * Pages that own their signed-out states (the auth forms, the public page and
 * the dev preview) are deliberately not redirected, and a failed call to the
 * server never redirects - the page's own error card stays the truth.
 */

export type OrgSessionStatus = 'loading' | 'ready' | 'unauthenticated' | 'wrong-portal' | 'unreachable';

export interface OrgSessionValue {
  kind?: OrgKind;
  status: OrgSessionStatus;
}

/** Exported so tests (and future consumers) can read the same context. */
export const OrgSessionContext = createContext<OrgSessionValue>({ status: 'loading' });

export const useOrgSession = (): OrgSessionValue => useContext(OrgSessionContext);
export const useOrgKind = (): OrgKind | undefined => useContext(OrgSessionContext).kind;

/** These pages render their own signed-out states; never bounce them. */
const OPEN_PAGES = ['/org/login', '/org/signup', '/org/landing', '/org/profile-setup'];

/**
 * The pages this guard owns. `/org/profile` matches exactly so that
 * `/org/profile-setup` (an OPEN_PAGE) is not swallowed by the prefix.
 */
const GUARDED_PAGES = [
  '/org/dashboard',
  '/org/feed',
  '/org/profile',
  '/org/verification',
  '/org/posts',
  '/org/drafts',
  '/org/settings',
  '/org/departments',
  '/org/courses',
  '/org/applications',
  '/org/people',
  '/org/team',
];

const matchesPage = (path: string, pages: readonly string[]) =>
  pages.some((href) => path === href || path.startsWith(`${href}/`));

/** Reads the session once; the axios interceptor refreshes an expired access token first. */
async function readSession(): Promise<OrgSessionValue> {
  try {
    const { data } = await apiClient.get('/api/auth/me');
    const accountType = typeof data?.accountType === 'string' ? data.accountType : '';
    if (isOrgKind(accountType)) return { kind: accountType, status: 'ready' };
    // Signed in, but through the wrong door (and the bare-principal answer
    // for a deleted user carries no accountType): let the page decide.
    if (accountType === 'individual') return { status: 'wrong-portal' };
    return { status: 'ready' };
  } catch (error) {
    if (isApiError(error) && error.status === 401) return { status: 'unauthenticated' };
    return { status: 'unreachable' };
  }
}

/** `?preview=1` is the dev-only design preview: it runs without a session. */
const isPreview = (): boolean =>
  process.env.NODE_ENV !== 'production' &&
  new URLSearchParams(window.location.search).get('preview') === '1';

export default function OrgSessionProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  /** Session answer tied to the path it was read for, so a stale one never redirects. */
  const [session, setSession] = useState<{ path: string; value: OrgSessionValue } | null>(null);
  const pendingPath = useRef<string | null>(null);

  useEffect(() => {
    if (matchesPage(pathname, OPEN_PAGES)) return;
    if (session?.path === pathname || pendingPath.current === pathname) return;
    pendingPath.current = pathname;
    let live = true;
    void readSession().then((value) => {
      if (live) setSession({ path: pathname, value });
    });
    return () => {
      live = false;
    };
  }, [pathname, session]);

  useEffect(() => {
    if (!matchesPage(pathname, GUARDED_PAGES)) return;
    if (session === null || session.path !== pathname || isPreview()) return;
    if (session.value.status === 'unauthenticated') router.replace('/org/login?error=session_expired');
    else if (session.value.status === 'wrong-portal') router.replace('/feed');
  }, [pathname, session, router]);

  return (
    <OrgSessionContext.Provider value={session?.value ?? { status: 'loading' }}>{children}</OrgSessionContext.Provider>
  );
}
