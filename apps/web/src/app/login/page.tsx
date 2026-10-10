'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import LoginForm from '@/components/auth/LoginForm';

function LoginScreen() {
  const searchParams = useSearchParams();

  // Task rule: /login?error=session_expired shows the alert banner.
  const sessionExpired = searchParams.get('error') === 'session_expired';
  // /login?verified=1 - set by the OTP screen after a successful verify.
  const verified = searchParams.get('verified') === '1';
  // /login?pending_approval=1 - *_admin accounts that must wait for an
  // administrator before they can sign in.
  const pendingApproval = searchParams.get('pending_approval') === '1';

  return (
    <LoginForm
      sessionExpired={sessionExpired}
      verified={verified}
      pendingApproval={pendingApproval}
      signupHref="/signup"
      forgotPasswordHref="/forgot-password"
    />
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginScreen />
    </Suspense>
  );
}
