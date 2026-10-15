'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthCard from '@/components/auth/AuthCard';
import AuthVisual from '@/components/auth/AuthVisual';
import IndividualSignupForm from '@/components/auth/IndividualSignupForm';
import { registerUser } from '@/lib/api/auth';
import type { SignupValues } from '@/lib/validation/signup';

/**
 * Individual registration only.
 *
 * The organisation and institution tracks have their own routes now, so
 * the tabs and the organisation-type selector that used to live here are
 * gone - keeping them would reintroduce the two account types this task
 * asked to separate.
 *
 * Built against the agreed M2-4-03 contract (shapes fixed Oct 12): the
 * payload below is what the real endpoint expects when it is wired on
 * Oct 16.
 */
const INDIVIDUAL_SUBTITLE =
  'Join the verified innovation network and start showcasing your projects.';

type AnimationName = 'profile' | 'email' | 'security';

/**
 * Animation per step of the individual form (steps 0-3, see
 * `IndividualSignupForm`).
 *
 * Only three Lottie files ship, so one has to repeat. The mapping is chosen
 * so the animation changes on EVERY step transition, and the two steps that
 * share one are both "how we contact you":
 *
 *   0 Email      -> email     (contact)
 *   1 Name       -> profile   (identity)
 *   2 Mobile     -> email     (contact again, but two steps later)
 *   3 Password   -> security  (safety)
 */
const STEP_ANIMATIONS: AnimationName[] = ['email', 'profile', 'email', 'security'];

/** Carries the email forward so /otp knows which code to verify. */
function otpHref(identifier: string, verification: unknown): string {
  const params = new URLSearchParams({ identifier, newUser: '1' });

  if (verification === 'failed') params.set('resend', '1');

  return `/otp?${params.toString()}`;
}

export default function SignupPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);

  async function handleIndividualSubmit(values: SignupValues) {
    const response = await registerUser({
      fullName: values.fullName,
      email: values.email,
      mobile: values.mobile,
      password: values.password,
      accountRole: 'student',
      acceptTerms: values.terms,
    });

    router.push(otpHref(values.email, response.verification));
  }

  const animation = STEP_ANIMATIONS[step] ?? 'profile';

  return (
    <AuthCard
      title="Create your IIHub Account"
      subtitle={INDIVIDUAL_SUBTITLE}
      align="center"
      width="md"
      footerPrompt="Already have an account?"
      footerLinkLabel="Sign in instead"
      footerLinkHref="/login"
      visual={<AuthVisual animation={animation} />}
      visualTitle="Your work, verified"
      visualSubtitle="Publish projects, earn tokens and join innovation Circles."
    >
      <IndividualSignupForm
        onSubmit={handleIndividualSubmit}
        onStepChange={setStep}
      />
    </AuthCard>
  );
}