import { OrgWorkspaceRouteSkeleton } from '@/components/app/PageSkeletons';

/** Shown while this route loads, in the page's own layout. */
export default function Loading() {
  return <OrgWorkspaceRouteSkeleton label="Loading students…" />;
}
