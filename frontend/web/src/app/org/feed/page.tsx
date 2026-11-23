'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Organisations and institutions use the same home feed as everyone else
 * (/feed), with their own extras there ("Our posts", the Dashboard entry).
 * This old address forwards, so bookmarks and older links still land home.
 */
export default function OrgFeedRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/feed');
  }, [router]);
  return <p className="p-6 text-center text-sm text-slate-500">Opening your feed…</p>;
}
