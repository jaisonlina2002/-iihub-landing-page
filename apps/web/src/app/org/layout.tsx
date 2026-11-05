'use client';

import type { ReactNode } from 'react';

import OrgSessionProvider from '@/components/org/org-session';

/**
 * Every /org/* screen shares one session guard and publishes the account
 * kind. The shell (top bar + sidebar) stays with each page family: the
 * workspace pages wrap themselves in OrgShell, while the auth forms and the
 * public page render their own layouts.
 */
export default function OrgLayout({ children }: { children: ReactNode }) {
  return <OrgSessionProvider>{children}</OrgSessionProvider>;
}
