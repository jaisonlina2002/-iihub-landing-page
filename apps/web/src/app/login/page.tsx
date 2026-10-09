'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import LoginForm from '@/components/auth/LoginForm';

function LoginScreen() {
  const searchParams = useSearchParams();

  // Task rule: /login?error=session_expired shows the alert banner.
  const sessionExpired = searchParams.get('error') === 'session_expired';
  // Kept for hand-off links; the OTP screen now routes to /dashboard.
  const verified = searchParams.get('verified') === '1';

  return (
    <LoginForm
      sessionExpired={sessionExpired}
      verified={verified}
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
