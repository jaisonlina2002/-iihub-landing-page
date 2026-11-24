'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import LoginForm from '@/features/identity/components/LoginForm';
import { AuthScreenSkeleton } from '@/shared/layout/PageSkeletons';
import { useSignedInRedirect } from '@/shared/session/useSignedInRedirect';

function LoginScreen() {
  const { checking } = useSignedInRedirect();
  const searchParams = useSearchParams();

  // Task rule: /login?error=session_expired shows the alert banner.
  const error = searchParams.get('error');
  const sessionExpired = error === 'session_expired' || error === 'signed_out';
  // Sent here by the socket when this session was ended from another device.
  const signedOutElsewhere = error === 'signed_out';

  // M2-4-09: an aborted Google round-trip returns here with a flag, so the
  // cancel path is explained rather than silent.
  const googleNotice =
    error === 'google_cancelled'
      ? ('cancelled' as const)
      : error === 'google_failed'
        ? ('failed' as const)
        : null;

  // Kept for hand-off links; the OTP screen now routes to /welcome.
  const verified = searchParams.get('verified') === '1';

  // /login?pending_approval=1 - set by the OTP screen for *_admin accounts.
  // The backend blocks every non-active account state, so these users are
  // told plainly that an administrator has to approve them before sign-in
  // works, instead of watching a rejected submit.
  const pendingApproval = searchParams.get('pending_approval') === '1';

  // M2-4-09: send the user back to the page they were heading for. Validated
  // by `resolvePostAuthPath` before it is ever navigated to.
  const callbackUrl = searchParams.get('callbackUrl');

  if (checking) {
    return <AuthScreenSkeleton />;
  }

  return (
    <LoginForm
      sessionExpired={sessionExpired}
      signedOutElsewhere={signedOutElsewhere}
      verified={verified}
      pendingApproval={pendingApproval}
      signupHref="/signup?type=individual"
      forgotPasswordHref="/forgot-password"
      callbackUrl={callbackUrl}
      googleNotice={googleNotice}
    />
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<AuthScreenSkeleton />}>
      <LoginScreen />
    </Suspense>
  );
}
