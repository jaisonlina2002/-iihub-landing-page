'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import AuthHeading, { ICONS } from '@/components/auth/AuthHeading';
import SignupShell from '@/components/auth/SignupShell';
import { goToPrototypeDashboard } from '@/lib/post-auth';

/**
 * Pre-profile onboarding card (Step 3 of the flow).
 *
 * Shown once, immediately after OTP verification and before
 * /profile-setup. It exists because a half-built profile is invisible to
 * everyone else on the platform, and the user should hear that from us
 * rather than discover it later.
 *
 * "Maybe Later" is not a failure path - it is a legitimate choice, so it
 * goes straight to the prototype home page with no nagging.
 */
export default function WelcomePage() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  function createProfile() {
    router.push('/profile-setup');
  }

  function maybeLater() {
    setLeaving(true);
    goToPrototypeDashboard();
  }

  return (
    <SignupShell>
      <AuthHeading
        icon={ICONS.check}
        title="One last step"
        subtitle="Your account is created and you're signed in."
      />

      <div className="space-y-4">
        {/* Why complete the profile - the whole reason this card exists. */}
        <div className="rounded-2xl bg-brand-mist p-4">
          <p className="text-sm leading-relaxed text-slate-700">
            Profiles that are{' '}
            <span className="font-semibold text-brand-navy">100% complete</span>{' '}
            are fully visible and discoverable to everyone else across the
            platform. An incomplete profile will not appear in search,
            directories or collaboration requests.
          </p>
        </div>

        <p className="text-center text-sm text-slate-500">
          It takes about 3 minutes. You can always finish it later from your
          account settings.
        </p>

        {/* Action 1 - primary CTA */}
        <button
          type="button"
          onClick={createProfile}
          disabled={leaving}
          className="flex w-full items-center justify-center rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Create Profile
        </button>

        {/* Action 2 - secondary, no nagging */}
        <button
          type="button"
          onClick={maybeLater}
          disabled={leaving}
          className="flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition-all hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {leaving ? 'Taking you home…' : 'Maybe Later'}
        </button>

        <p className="text-center text-xs text-slate-500">
          Signed in as you.{' '}
          <Link
            href="/login"
            className="font-semibold text-orange-700 hover:underline"
          >
            Not you?
          </Link>
        </p>
      </div>
    </SignupShell>
  );
}
