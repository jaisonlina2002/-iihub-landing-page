'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import GoogleConfirmForm from '@/features/identity/components/GoogleConfirmForm';
import { AuthScreenSkeleton } from '@/shared/layout/PageSkeletons';

/**
 * First-time Google OAuth confirmation (M2-4-09).
 *
 * DATA SOURCE
 * -----------
 * M2-4-07 is not built yet, so there is no pending-OAuth endpoint to read
 * the profile from. This screen therefore takes `?name=` and `?email=` off
 * the callback URL as a stand-in. See `docs/api/backend-changes.md` §2 — when
 * M2-4-07 ships, swap this for a fetch against the pending session and
 * delete the query-parameter path. The form itself needs no change.
 *
 * ABORT / ERROR
 * -------------
 * A cancelled or failed Google round-trip lands here with `?error=`. That
 * is routed straight back to `/login`, carrying a flag that makes the sign-in
 * screen show the matching inline banner — the user never sees a blank page
 * or a form with no explanation.
 */
function GoogleConfirmScreen() {
  const router = useRouter();
  const params = useSearchParams();

  const oauthError = params.get('error');
  const name = params.get('name')?.trim() ?? '';
  const email = params.get('email')?.trim() ?? '';

  const aborted = oauthError !== null || !name || !email;

  useEffect(() => {
    if (!aborted) return;

    if (oauthError === 'cancelled') {
      router.replace('/login?error=google_cancelled');
      return;
    }

    router.replace('/login?error=google_failed');
  }, [aborted, oauthError, router]);

  // Only the skeleton while the redirect runs — showing the form for a frame
  // would flash fields the user cannot use.
  if (aborted) return <AuthScreenSkeleton label="Returning to sign in…" />;

  return <GoogleConfirmForm name={name} email={email} />;
}

export default function GoogleConfirmPage() {
  return (
    <Suspense fallback={<AuthScreenSkeleton />}>
      <GoogleConfirmScreen />
    </Suspense>
  );
}
