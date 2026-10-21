'use client';

import { useRouter } from 'next/navigation';
import AuthCard from '@/components/auth/AuthCard';
import AuthVisual from '@/components/auth/AuthVisual';
import OrgLoginForm from '@/components/auth/OrgLoginForm';
import { loginOrganisation } from '@/lib/api/org';

/** Organisation sign-in (M2-4-12). */

const SUBTITLE = 'Sign in to manage your organisation and verify your team.';

export default function OrgLoginPage() {
  const router = useRouter();

  async function handleSubmit(identifier: string, password: string) {
    await loginOrganisation({ email: identifier, password });
    router.push('/org/landing');
  }

  return (
    <AuthCard
      title="Organisation sign in"
      subtitle={SUBTITLE}
      visual={<AuthVisual animation="organization" />}
      visualTitle="Welcome back"
      visualSubtitle="Manage your organisation's verified work and team members."
      footerPrompt="Not registered yet?"
      footerLinkLabel="Register your organisation"
      footerLinkHref="/org/signup"
    >
      <OrgLoginForm onSubmit={handleSubmit} />
    </AuthCard>
  );
}