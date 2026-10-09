'use client';

import { useRouter } from 'next/navigation';
import SignupView from '@/components/auth/SignupView';
import { registerUser } from '@/lib/api/auth';
import type { SignupValues } from '@/lib/validation/signup';

export default function SignupPage() {
  const router = useRouter();

  async function handleSubmit(values: SignupValues) {
    // validation/signup.ts already ran inside SignupView. `RegisterDto` on the
    // backend requires all six of these - a shorter payload is rejected 400.
    const response = await registerUser({
      fullName: values.fullName,
      email: values.email,
      mobile: values.mobile,
      password: values.password,
      // No role picker on this screen yet, so every self-serve account starts
      // as a student. `@IsIn(ACCOUNT_ROLES)` rejects a missing value.
      accountRole: 'student',
      // The DTO demands the literal boolean `true` ("true"/1/undefined fail).
      acceptTerms: values.terms,
    });

    // Carry the email forward so /otp knows what code to verify. Even when
    // `verification` is 'failed' we still navigate: the OTP screen has the
    // Resend button, which is what the backend message tells the user to use.
    const params = new URLSearchParams({
      identifier: values.email,
      newUser: '1',
    });

    if (response.verification === 'failed') {
      params.set('resend', '1');
    }

    router.push(`/otp?${params.toString()}`);
  }

  return <SignupView onSubmit={handleSubmit} loginHref="/login" />;
}