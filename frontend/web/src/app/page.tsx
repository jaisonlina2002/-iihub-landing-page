import type { Metadata } from 'next';

import LandingPage from '@/features/landing/LandingPage';
import { SITE_DESCRIPTION, SITE_TITLE, publicPageMetadata } from '@/shared/utils/site';

const base = publicPageMetadata('/', SITE_TITLE, SITE_DESCRIPTION);

// The home page shows the full name on its own, without the "| I2HUB" suffix.
export const metadata: Metadata = {
  ...base,
  title: { absolute: SITE_TITLE },
  openGraph: { ...base.openGraph, title: SITE_TITLE },
  twitter: { ...base.twitter, title: SITE_TITLE },
};

export default function Home() {
  return <LandingPage />;
}
