'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthCard from '@/components/auth/AuthCard';
import AuthAnimation from '@/components/auth/AuthAnimation';
import AuthTabs, { type AuthTabId } from '@/components/auth/AuthTabs';
import IndividualSignupForm from '@/components/auth/IndividualSignupForm';
import OrganizationSignupForm, {
  type OrgSignupValues,
} from '@/components/auth/OrganizationSignupForm';
import { registerUser, type AccountRole, type RegisterPayload } from '@/lib/api/auth';
import type { SignupValues } from '@/lib/validation/signup';

/**
 * Role sent for organization sign-ups.
 *
 * The backend has no `organization` account role yet, and
 * RegisterDto rejects anything outside ACCOUNT_ROLES.
 *
 * TODO(org): move to college_admin / corporate_admin once the
 * Super Admin approval task ships.
 */
const ORGANIZATION_SIGNUP_ROLE: AccountRole = 'employee';

const INDIVIDUAL_SUBTITLE =
  'Join the verified innovation network and start showcasing your projects.';

type AnimationName = 'profile' | 'email' | 'security' | 'organization';
const STEP_ANIMATIONS: AnimationName[] = ['profile', 'email', 'security'];

/** Carries the email forward so /otp knows which code to verify. */
function otpHref(identifier: string, verification: unknown): string {
  const params = new URLSearchParams({ identifier, newUser: '1' });

  if (verification === 'failed') params.set('resend', '1');

  return `/otp?${params.toString()}`;
}

export default function SignupPage() {
  const router = useRouter();
  const [tab, setTab] = useState<AuthTabId>('individual');
  const [individualStep, setIndividualStep] = useState(0);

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

  async function handleOrganizationSubmit(values: OrgSignupValues) {
    const payload: RegisterPayload = {
      fullName: values.adminContact,
      email: values.domainEmail,
      mobile: values.mobile,
      password: values.password,
      accountRole: ORGANIZATION_SIGNUP_ROLE,
      acceptTerms: values.terms,
    };

    const response = await registerUser(payload);

    router.push(otpHref(values.domainEmail, response.verification));
  }

  const animation: AnimationName =
    tab === 'organization'
      ? 'organization'
      : STEP_ANIMATIONS[individualStep] ?? 'profile';

  return (
    <AuthCard
      title="Create your IIHub Account"
      subtitle={tab === 'individual' ? INDIVIDUAL_SUBTITLE : undefined}
      align="center"
      width="md"
      footerPrompt="Already have an account?"
      footerLinkLabel="Sign in instead"
      footerLinkHref="/login"
    >
      <AuthAnimation animation={animation} />

      <AuthTabs active={tab} onChange={setTab} />

      <div
        role="tabpanel"
        id={`signup-panel-${tab}`}
        aria-labelledby={`signup-tab-${tab}`}
      >
        {tab === 'individual' ? (
          <IndividualSignupForm
            onSubmit={handleIndividualSubmit}
            onStepChange={setIndividualStep}
          />
        ) : (
          <OrganizationSignupForm onSubmit={handleOrganizationSubmit} />
        )}
      </div>
    </AuthCard>
  );
}