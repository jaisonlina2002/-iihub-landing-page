'use client';

import { useRouter } from 'next/navigation';
import SignupShell from '@/features/identity/components/SignupShell';
import OrgSignupForm from '@/features/identity/components/OrgSignupForm';
import { registerOrganisation, type OrgTypeValue } from '@/features/organization/api/org';
import type { OrgSignupValues } from '@shared/validation/org';
import { AuthScreenSkeleton } from '@/shared/layout/PageSkeletons';
import { useSignedInRedirect } from '@/shared/session/useSignedInRedirect';

/**
 * Organisation registration (M2-4-12).
 *
 * The counterpart to `/signup`, which is individual-only since M2-4-03.
 * The two tracks have no shared form on purpose: this one collects an
 * organisation name, type and domain, and refuses public mailboxes, none of
 * which apply to a person joining on their own behalf.
 *
 * On success the administrator is routed to `/otp` to enter the code sent to
 * their work email; once it is verified they see `/org/welcome`, then the profile steps and the feed.
 */

export default function OrgSignupPage() {
  const { checking } = useSignedInRedirect();
  const router = useRouter();

  if (checking) {
    return <AuthScreenSkeleton />;
  }

  async function handleSubmit(values: OrgSignupValues) {
    // `organisationType` is typed as a plain string on the form so the
    // dropdown can hold an unchosen `''`; `validateOrgSignup` has already
    // proved it is one of ORGANISATION_TYPES by the time we get here, so the
    // narrow to the API's union is safe.
    const response = await registerOrganisation({
      organisationName: values.organisationName.trim(),
      organisationType: values.organisationType as OrgTypeValue,
      contactPersonName: values.contactPersonName.trim(),
      designation: values.designation.trim(),
      email: values.workEmail.trim(),
      mobile: values.mobile,
      website: values.website || undefined,
      password: values.password,
      acceptTerms: values.terms,
    });

    // The organisation is only approved once the admin proves they own the
    // work-email domain: the code sent to that address is entered on /otp,
    // which then signs them in and opens the organisation page.
    const params = new URLSearchParams({
      identifier: values.workEmail.trim(),
      kind: 'org',
    });

    // The endpoint reports `verification: 'sent' | 'failed'`, same as the
    // member track. A failed send does not stop the flow - the code screen
    // says so and offers Resend.
    if (response.verification === 'failed') params.set('resend', '1');

    router.push(`/otp?${params.toString()}`);
  }

  return (
    <SignupShell
      footerPrompt="Already represent an organisation?"
      footerLinkLabel="Sign in"
      footerLinkHref="/org/login"
    >
      <OrgSignupForm onSubmit={handleSubmit} />
    </SignupShell>
  );
}
