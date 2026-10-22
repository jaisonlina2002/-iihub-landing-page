'use client';

import { useRouter } from 'next/navigation';
import AccountTypeSwitch from '@/components/auth/AccountTypeSwitch';
import AuthCard from '@/components/auth/AuthCard';
import AuthVisual from '@/components/auth/AuthVisual';
import OrgLoginForm from '@/components/auth/OrgLoginForm';
import { loginOrganisation } from '@/lib/api/org';

/**
 * Organisation sign-in (M2-4-12).
 *
 * Deliberately a separate door from `/login`, which is individual-only
 * since M2-4-03. The distinction is enforced server-side: an individual
 * credential presented here is answered with `403`, and the form turns that
 * into guidance pointing back to `/login` rather than a credential error.
 */

const SUBTITLE = 'Sign in to manage your organisation or institute and verify your team.';

export default function OrgLoginPage() {
  const router = useRouter();

  async function handleSubmit(identifier: string, password: string) {
    await loginOrganisation({ email: identifier, password });

    // The organisation home is the minimal landing view for now; it grows
    // into the full dashboard in a later milestone.
    router.push('/org/landing');
  }

  return (
    <AuthCard
      title="Organisation Sign In"
      subtitle={SUBTITLE}
      accountSwitch={<AccountTypeSwitch current="organisation" mode="signin" />}
      visual={<AuthVisual animation="login" />}
      visualTitle="Welcome back"
      visualSubtitle="Manage your organisation or institute's verified work and team members."
      footerPrompt="Not registered yet?"
      footerLinkLabel="Register your organisation"
      footerLinkHref="/org/signup"
    >
      <OrgLoginForm onSubmit={handleSubmit} />
    </AuthCard>
  );
}
