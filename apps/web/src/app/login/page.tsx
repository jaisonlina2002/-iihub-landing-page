'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import LoginView, { type LoginValues } from '@/components/auth/LoginView';
import { loginUser } from '@/lib/api/auth';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Task rule: /login?error=session_expired shows the alert banner.
  const sessionExpired = searchParams.get('error') === 'session_expired';
  // Post-OTP verification lands here with a success banner (no /profile-setup).
  const verified = searchParams.get('verified') === '1';

  async function handleSubmit(values: LoginValues) {
    // LoginView already validated the email + password shape.
    await loginUser({
      email: values.email,
      password: values.password,
    });

    // Tokens were set as httpOnly cookies by the API - nothing to persist
    // in JS; the browser attaches them to every subsequent API call.
    router.push('/');
  }

  return (
    <LoginView
      onSubmit={handleSubmit}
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
      <LoginForm />
    </Suspense>
  );
}