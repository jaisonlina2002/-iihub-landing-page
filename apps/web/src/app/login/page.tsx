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

  async function handleSubmit(values: LoginValues) {
    // LoginView already validated the email + password shape.
    await loginUser({
      email: values.email,
      password: values.password,
    });

    // TODO: persist accessToken / refreshToken once a storage or cookie
    // strategy is agreed. Until then we simply land on the home page.
    router.push('/');
  }

  return (
    <LoginView
      onSubmit={handleSubmit}
      sessionExpired={sessionExpired}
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