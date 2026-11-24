'use client';

import { useRouter } from 'next/navigation';
import AuthAnimation from '@/features/identity/components/AuthAnimation';
import AuthSplitShell, { Accent } from '@/features/identity/components/AuthSplitShell';
import OrgLoginForm from '@/features/identity/components/OrgLoginForm';
import { loginOrganisation } from '@/features/organization/api/org';
import { AuthScreenSkeleton } from '@/shared/layout/PageSkeletons';
import { useSignedInRedirect } from '@/shared/session/useSignedInRedirect';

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
  const { checking } = useSignedInRedirect();
  const router = useRouter();

  if (checking) {
    return <AuthScreenSkeleton />;
  }

  async function handleSubmit(identifier: string, password: string) {
    await loginOrganisation({ email: identifier, password });

    // The feed is home for everyone; the dashboard is one click away in its left column.
    router.replace('/feed');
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
