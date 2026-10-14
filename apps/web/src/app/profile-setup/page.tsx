'use client';

import AuthCard from '@/components/auth/AuthCard';

/**
 * Profile setup destination.
 *
 * Placeholder: M2-4-05 owns the actual form. Landing here is what the
 * "Create Profile" button on /welcome must do, and the route has to exist
 * before that link can be verified - it was a 404 until now.
 */
export default function ProfileSetupPage() {
  return (
    <AuthCard
      title="Set up your profile"
      subtitle="Complete it to make your profile visible and discoverable."
      align="center"
      width="md"
    >
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm text-slate-600">
          The profile form ships with M2-4-05. This route exists so the
          onboarding flow resolves end to end instead of returning a 404.
        </p>
        <ul className="space-y-1.5 text-sm text-slate-600">
          <li>• Personal details and photograph</li>
          <li>• Institution or organisation</li>
          <li>• Skills, projects and interests</li>
        </ul>
      </div>

      <p className="text-center text-xs text-slate-500">
        100% complete = fully visible to everyone on the platform.
      </p>
    </AuthCard>
  );
}