'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthCard from '@/components/auth/AuthCard';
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
 * `RegisterDto` rejects anything outside `ACCOUNT_ROLES`.
 *
 * `employee` is used as the placeholder because it is one of the roles that
 * `stateAfterEmailVerified()` moves straight to `active` - so an organization
 * admin can complete registration, verify the OTP and sign in.
 *
 * `college_admin` and `corporate_admin` are the semantically correct choices
 * for Institution and Company/Startup, but both land in `pending_approval`,
 * and `auth.service.ts` refuses to log in any account that is not `active`
 * (TC_AUTH_004). There is no Super Admin approval screen yet, so switching to
 * them today would make organization accounts unable to sign in at all.
 *
 * TODO(org): move to `college_admin` / `corporate_admin` once the Super Admin
 * approval task ships.
 */
const ORGANIZATION_SIGNUP_ROLE: AccountRole = 'employee';

const INDIVIDUAL_SUBTITLE =
  'Join the verified innovation network and start showcasing your projects.';

/** Carries the email forward so `/otp` knows which code to verify. */
function otpHref(identifier: string, verification: unknown): string {
  const params = new URLSearchParams({ identifier, newUser: '1' });

  // Even when `verification` is 'failed' we still navigate: the OTP screen
  // has the Resend button, which is what the backend message tells the
  // user to use.
  if (verification === 'failed') params.set('resend', '1');

  return `/otp?${params.toString()}`;
}

export default function SignupPage() {
  const router = useRouter();
  const [tab, setTab] = useState<AuthTabId>('individual');

  async function handleIndividualSubmit(values: SignupValues) {
    // validation/signup.ts already ran inside IndividualSignupForm.
    // `RegisterDto` requires all six of these - a shorter payload is 400.
    const response = await registerUser({
      fullName: values.fullName,
      email: values.email,
      mobile: values.mobile,
      password: values.password,
      // No role picker on the individual track, so every self-serve
      // account starts as a student. `@IsIn(ACCOUNT_ROLES)` rejects a
      // missing value.
      accountRole: 'student',
      // The DTO demands the literal boolean `true` ("true"/1/undefined fail).
      acceptTerms: values.terms,
    });

    router.push(otpHref(values.email, response.verification));
  }

  async function handleOrganizationSubmit(values: OrgSignupValues) {
    const payload: RegisterPayload = {
      // The admin contact is the natural `fullName` - the DTO forbids
      // digits, which a registration certificate number would contain.
      fullName: values.adminContact,
      email: values.domainEmail,
      mobile: values.mobile,
      password: values.password,
      accountRole: ORGANIZATION_SIGNUP_ROLE,
      acceptTerms: values.terms,
    };

    // NOTE: organizationName, registrationId and organizationType are
    // deliberately NOT sent. `main.ts` runs ValidationPipe with
    // `whitelist: true, forbidNonWhitelisted: true`, so any extra key is a
    // 400 rather than a silent drop. Persisting them needs an `organizations`
    // table and an endpoint - a backend task (Master Doc 7.3.2).
    const response = await registerUser(payload);

    router.push(otpHref(values.domainEmail, response.verification));
  }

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
      <AuthTabs active={tab} onChange={setTab} />

      <div
        role="tabpanel"
        id={`signup-panel-${tab}`}
        aria-labelledby={`signup-tab-${tab}`}
      >
        {tab === 'individual' ? (
          <IndividualSignupForm onSubmit={handleIndividualSubmit} />
        ) : (
          <OrganizationSignupForm onSubmit={handleOrganizationSubmit} />
        )}
      </div>
    </AuthCard>
  );
}
