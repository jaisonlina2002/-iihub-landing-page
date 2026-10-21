'use client';

import { useRouter } from 'next/navigation';
import AuthCard from '@/components/auth/AuthCard';
import AuthVisual from '@/components/auth/AuthVisual';
import OrgSignupForm from '@/components/auth/OrgSignupForm';
import { registerOrganisation, type OrgTypeValue } from '@/lib/api/org';
import type { OrgSignupValues } from '@/lib/validation/org';

/** Organisation registration (M2-4-12). */

const SUBTITLE =
  'Register your organisation so your team can verify its work under one verified domain.';

export default function OrgSignupPage() {
  const router = useRouter();

  async function handleSubmit(values: OrgSignupValues) {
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

    const params = new URLSearchParams({ verified: '1' });
    const name = values.organisationName.trim();
    if (name) params.set('name', name);

    if (response.verification === 'failed') params.set('resend', '1');

    router.push(`/org/landing?${params.toString()}`);
  }

  return (
    <AuthCard
      title="Register your organisation"
      subtitle={SUBTITLE}
      align="center"
      width="md"
      footerPrompt="Already represent an organisation?"
      footerLinkLabel="Sign in"
      footerLinkHref="/org/login"
      visual={<AuthVisual animation="organization" />}
      visualTitle="Register your organisation"
      visualSubtitle="One verified domain for every project your team publishes."
    >
      <OrgSignupForm onSubmit={handleSubmit} />
    </AuthCard>
  );
}