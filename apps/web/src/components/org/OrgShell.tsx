'use client';

import type { ReactNode } from 'react';

import AppShell from '@/components/app/AppShell';

import OrgWorkspace from './OrgWorkspace';

/**
 * The organisation workspace shell every dashboard screen shares: the
 * signed-in top bar with the sidebar beside the page. Replaces the
 * AppShell + OrgWorkspace pair each page used to assemble itself.
 */
export default function OrgShell({ children }: { children: ReactNode }) {
  return (
    <AppShell variant="org">
      <OrgWorkspace>{children}</OrgWorkspace>
    </AppShell>
  );
}
