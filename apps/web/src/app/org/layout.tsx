import type { Metadata } from 'next';

import { NOINDEX } from '@/lib/site';

/**
 * Organisation screens are signed-in, so the section defaults to noindex; the
 * public sign-in and sign-up pages under it opt back in. No title here: a
 * plain-string title on a layout would stop its pages getting " | I2HUB".
 */
export const metadata: Metadata = { robots: NOINDEX };

export default function OrgLayout({ children }: { children: React.ReactNode }) {
  return children;
}
