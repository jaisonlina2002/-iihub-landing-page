'use client';

import { useRouter } from 'next/navigation';
import AuthCard from '@/components/auth/AuthCard';
import IndividualSignupForm from '@/components/auth/IndividualSignupForm';
import { registerUser } from '@/lib/api/auth';
import type { SignupValues } from '@/lib/validation/signup';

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
const SUBTITLE =
  'Join the verified innovation network and start showcasing your projects.';

/** Carries the email forward so /otp knows which code to verify. */
function otpHref(identifier: string, verification: unknown): string {
  const params = new URLSearchParams({ identifier, newUser: '1' });

  if (verification === 'failed') params.set('resend', '1');

  return `/otp?${params.toString()}`;
}

export default function SignupPage() {
  const router = useRouter();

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
    <AuthCard
      title="Create your I2Hub Account"
      subtitle={SUBTITLE}
      align="center"
      width="md"
      footerPrompt="Already have an account?"
      footerLinkLabel="Sign in instead"
      footerLinkHref="/login"
    >
      <IndividualSignupForm
        onSubmit={handleIndividualSubmit}
        onChooseOrganisation={() => router.push('/org/signup')}
      />
    </AuthCard>
  );
}