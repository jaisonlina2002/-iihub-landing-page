'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import GoogleConfirmForm from '@/features/identity/components/GoogleConfirmForm';
import { getGooglePendingProfile } from '@/features/identity/api/auth';
import { AuthScreenSkeleton } from '@/shared/layout/PageSkeletons';

/**
 * First-time Google OAuth confirmation (M2-4-09).
 *
 * The verified profile is held server-side behind the pending OAuth cookie set
 * by the Google callback. Fetch it here instead of reading PII from the URL.
 */
function GoogleConfirmScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const oauthError = params.get('error');

  const [profile, setProfile] = useState<{ name: string; email: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (oauthError === 'cancelled') {
      router.replace('/login?error=google_cancelled');
      return;
    }
    if (oauthError) {
      router.replace('/login?error=google_failed');
      return;
    }

    let cancelled = false;
    getGooglePendingProfile()
      .then((pending) => {
        if (cancelled) return;
        if (!pending?.name || !pending?.email) {
          setFailed(true);
          return;
        }
        setProfile({ name: pending.name, email: pending.email });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [oauthError, router]);

  useEffect(() => {
    if (failed) router.replace('/login?error=google_failed');
  }, [failed, router]);

  if (oauthError || failed || !profile) {
    return <AuthScreenSkeleton label="Returning to sign in…" />;
  }

  return <GoogleConfirmForm name={profile.name} email={profile.email} />;
}

export default function GoogleConfirmPage() {
  return (
    <Suspense fallback={<AuthScreenSkeleton />}>
      <GoogleConfirmScreen />
    </Suspense>
  );
}
