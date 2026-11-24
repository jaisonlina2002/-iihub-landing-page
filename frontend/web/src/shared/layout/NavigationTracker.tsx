'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

import { recordPathname, recordPopState } from '@/shared/ui/inAppHistory';

/**
 * Counts the steps taken inside the app on this page load, so the shared Back
 * button knows whether going back stays on this site (shared/ui/inAppHistory).
 * Mounted once in the root layout; renders nothing.
 */
export default function NavigationTracker() {
  const pathname = usePathname() ?? '';

  useEffect(() => {
    const onPop = () => recordPopState();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    recordPathname(pathname);
  }, [pathname]);

  return null;
}
