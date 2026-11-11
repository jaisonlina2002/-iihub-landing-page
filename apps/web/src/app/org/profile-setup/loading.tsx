import { SetupRouteSkeleton } from '@/components/app/PageSkeletons';

/** Shown while this route loads, in the page's own layout. */
export default function Loading() {
  return <SetupRouteSkeleton label="Loading your organisation profile…" />;
}
