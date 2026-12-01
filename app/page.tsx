import type { Metadata } from 'next';

import LandingPage from '@/features/landing/LandingPage';
import { NOINDEX, SITE_DESCRIPTION, SITE_TITLE } from '@/shared/utils/site';

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  robots: NOINDEX,
};

export default function Home() {
  return <LandingPage />;
}
