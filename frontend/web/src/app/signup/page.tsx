'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import SignupShell from '@/features/identity/components/SignupShell';
import IndividualSignupForm from '@/features/identity/components/IndividualSignupForm';
import { registerUser } from '@/features/identity/api/auth';
import type { SignupValues } from '@shared/validation/signup';
import { AuthScreenSkeleton } from '@/shared/layout/PageSkeletons';
import { useSignedInRedirect } from '@/shared/session/useSignedInRedirect';

/**
 * Individual registration only.
 *
 * The organisation and institution tracks have their own routes now (see
 * M2-4-12), so there are no tabs and no organisation form here.
 *
 * `POST /api/auth/register` takes: firstName (required), lastName
 * (optional), email, mobile, password, acceptTerms. It rejects unknown
 * fields with a 400, so `fullName` and `accountRole` must NOT be sent.
 * Personas are chosen later, in profile setup.
 */
/** Carries the email forward so /otp knows which code to verify. */
function otpHref(identifier: string, verification: unknown): string {
  const params = new URLSearchParams({ identifier, newUser: '1' });

  if (verification === 'failed') params.set('resend', '1');

  return `/otp?${params.toString()}`;
}

function SignupScreen() {
  const { checking } = useSignedInRedirect();
  const router = useRouter();
  // /signup shows the account-type screen first (the home page's Sign up
  // button); /signup?type=individual ("Create an account" on the sign-in
  // page) skips straight to the details.
  const startAtDetails = useSearchParams().get('type') === 'individual';

  if (checking) {
    return <AuthScreenSkeleton />;
  }

  async function handleIndividualSubmit(values: SignupValues) {
    const lastName = values.lastName.trim();

    const response = await registerUser({
      firstName: values.firstName.trim(),
      // Optional: leave the key out entirely when it is empty.
      ...(lastName ? { lastName } : {}),
      email: values.email,
      mobile: values.mobile,
      password: values.password,
      acceptTerms: values.terms,
    });

    router.push(otpHref(values.email, response.verification));
  }

  return (
    <SignupShell
      footerPrompt="Already have an account?"
      footerLinkLabel="Sign in instead"
      footerLinkHref="/login"
    >
      <IndividualSignupForm
        onSubmit={handleIndividualSubmit}
        onChooseOrganisation={() => router.push('/org/signup')}
        startAtDetails={startAtDetails}
      />
    </SignupShell>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<AuthScreenSkeleton />}>
      <SignupScreen />
    </Suspense>
  );
}
