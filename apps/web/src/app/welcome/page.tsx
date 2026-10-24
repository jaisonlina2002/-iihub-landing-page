'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import AuthAnimation from '@/components/auth/AuthAnimation';
import AuthHeading, { ICONS } from '@/components/auth/AuthHeading';
import SignupShell from '@/components/auth/SignupShell';
import WelcomeHero from '@/components/auth/WelcomeHero';
import { goToPrototypeDashboard } from '@/lib/post-auth';

/**
 * Pre-profile onboarding card (Step 3 of the flow).
 *
 * Shown once, immediately after OTP verification and before
 * /profile-setup. It opens with a welcome note, then explains why a complete
 * profile matters: a half-built profile is invisible to everyone else on the
 * platform, and the user should hear that from us rather than discover it
 * later.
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
    <SignupShell
      // The scene lives on the page background, to the right of the card, so
      // the card stays a single centred screen. Hidden on narrow screens.
      backdrop={
        <div className="absolute right-[1.5%] top-1/2 w-[32vw] max-w-[560px] -translate-y-1/2">
          <AuthAnimation animation="welcome" fill />
        </div>
      }
    >
      <AuthHeading
        icon={ICONS.sparkle}
        visual={<WelcomeHero />}
        title="Welcome to I2Hub!"
        subtitle="Your account is ready and you're signed in."
      />

      <div className="space-y-4">
        {/* Why complete the profile - the whole reason this section exists. */}
        <div className="rounded-2xl bg-brand-mist p-4">
          <p className="font-heading text-sm font-bold text-brand-navy">
            Complete your profile
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Complete profiles are fully visible across the platform. You will:
          </p>
          <ul className="mt-2 space-y-1.5">
            {[
              'Appear in search and directories',
              'Receive collaboration requests',
              'Stand out with a 100% complete profile',
            ].map((item) => (
              <li key={item} className="flex items-center gap-2 text-sm text-slate-600">
                <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-emerald-600" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" clipRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm3.78-9.72a.75.75 0 0 0-1.06-1.06L9 10.94 7.28 9.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.06 0l4.25-4.25z" />
                </svg>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-center text-sm text-slate-500 [@media(max-height:700px)]:hidden">
          It takes about 3 minutes. You can always finish it later, and
          manage who sees it from{" "}
          <Link href="/account" className="font-semibold text-brand-navy underline-offset-2 hover:underline">
            your account
          </Link>
          .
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
