'use client';

import { useRouter } from 'next/navigation';
import AuthAnimation from '@/components/auth/AuthAnimation';
import AuthSplitShell, { Accent } from '@/components/auth/AuthSplitShell';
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

    // First stop after signing in: fill in the organisation profile. It has a
    // "Skip for now" link to the landing view.
    router.push('/org/profile-setup');
  }

  return (
    <AuthSplitShell
      current="organisation"
      mode="signin"
      title="Organisation Sign In"
      subtitle={SUBTITLE}
      heroTitle={
        <>
          Build trust <Accent>as a team</Accent>
        </>
      }
      heroSubtitle="Verify your team and projects, and grow your reputation across India's innovation network."
      visual={<AuthAnimation animation="business-team" fill />}
      footerPrompt="Not registered yet?"
      footerLinkLabel="Register your organisation"
      footerLinkHref="/org/signup"
    >
      <OrgLoginForm onSubmit={handleSubmit} />
    </AuthSplitShell>
  );
}
