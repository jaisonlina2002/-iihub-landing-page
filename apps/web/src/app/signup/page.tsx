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
import {
  registerUser,
  type AccountRole,
  type RegisterPayload,
} from '@/lib/api/auth';
import type { SignupValues } from '@/lib/validation/signup';

/**
 * The backend does not yet support a dedicated organization role.
 */
const ORGANIZATION_SIGNUP_ROLE: AccountRole = 'employee';

const INDIVIDUAL_SUBTITLE =
  'Join the verified innovation network and start showcasing your projects.';

type AnimationName = 'profile' | 'email' | 'security' | 'organization';

const STEP_ANIMATIONS: AnimationName[] = [
  'profile',
  'email',
  'security',
];

/** Carries the email forward so /otp knows which code to verify. */
function otpHref(identifier: string, verification: unknown): string {
  const params = new URLSearchParams({
    identifier,
    newUser: '1',
  });

  if (verification === 'failed') {
    params.set('resend', '1');
  }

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

      {tab === 'individual' && (
        <>
          <button
            type="button"
            onClick={() => {
              window.alert(
                'Google signup is not connected yet. Please sign up using email.',
              );
            }}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 48 48"
              className="h-5 w-5"
            >
              <path
                fill="#4285F4"
                d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"
              />
              <path
                fill="#34A853"
                d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44Z"
              />
              <path
                fill="#FBBC05"
                d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.2H5.8a20 20 0 0 0 0 17.6l6.8-5.2Z"
              />
              <path
                fill="#EA4335"
                d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8A19.5 19.5 0 0 0 24 4 20 20 0 0 0 5.8 15.2l6.8 5.2C14.2 15.6 18.7 12 24 12Z"
              />
            </svg>

            Continue with Google
          </button>

          <div
            className="flex items-center gap-3 py-1"
            aria-hidden="true"
          >
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              or sign up with email
            </span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>
        </>
      )}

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
          <OrganizationSignupForm
            onSubmit={handleOrganizationSubmit}
          />
        )}
      </div>
    </AuthCard>
  );
}
