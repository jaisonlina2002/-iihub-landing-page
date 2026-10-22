'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AuthCard from '@/components/auth/AuthCard';
import OrgSignupForm from '@/components/auth/OrgSignupForm';
import { registerOrganisation, type OrgTypeValue } from '@/lib/api/org';
import type { OrgSignupValues } from '@/lib/validation/org';

/**
 * Organisation registration (M2-4-12).
 *
 * The counterpart to `/signup`, which is individual-only since M2-4-03.
 * The two tracks have no shared form on purpose: this one collects an
 * organisation name, type and domain, and refuses public mailboxes, none of
 * which apply to a person joining on their own behalf.
 *
 * On success the administrator is routed to `/org/landing`, which is the
 * minimal post-verification view the task calls for.
 */

const SUBTITLE =
  'Register your organisation or institute so your team can verify its work under one verified domain.';

export default function OrgSignupPage() {
  const router = useRouter();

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

    // Carry the name forward so the landing view can greet them without
    // another round trip.
    const params = new URLSearchParams({ verified: '1' });
    const name = values.organisationName.trim();
    if (name) params.set('name', name);

    // The endpoint reports `verification: 'sent' | 'failed'`, same as the
    // member track. A failed send does not stop the flow - the person can
    // request another code from the landing view.
    if (response.verification === 'failed') params.set('resend', '1');

    router.push(`/org/landing?${params.toString()}`);
  }

  return (
    <AuthCard
      title="Register your organisation or institute"
      subtitle={SUBTITLE}
      align="center"
      width="md"
      accountSwitch={
        <Link
          href="/signup"
          className="rounded text-sm font-semibold text-orange-700 underline-offset-4 hover:text-orange-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2"
        >
          &larr; Not an organization? Sign up as an individual
        </Link>
      }
      footerPrompt="Already represent an organisation?"
      footerLinkLabel="Sign in"
      footerLinkHref="/org/login"
    >
      <OrgSignupForm onSubmit={handleSubmit} />
    </AuthCard>
  );
}
