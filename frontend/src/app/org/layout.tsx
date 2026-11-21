import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import OrgSessionProvider from '@/features/organization/components/org-session';
import { NOINDEX } from '@/shared/utils/site';

/**
 * Organisation screens are signed-in, so the section defaults to noindex; the
 * public sign-in and sign-up pages under it opt back in. No title here: a
 * plain-string title on a layout would stop its pages getting " | I2HUB".
 */
export const metadata: Metadata = { robots: NOINDEX };

/**
 * Every /org/* screen also shares one session guard and publishes the account
 * kind (a client component, rendered from this server layout). The shell (top
 * bar + sidebar) stays with each page family: the workspace pages wrap
 * themselves in OrgShell, while the auth forms and the public page render
 * their own layouts.
 */
export default function OrgLayout({ children }: { children: ReactNode }) {
  return <OrgSessionProvider>{children}</OrgSessionProvider>;
}
