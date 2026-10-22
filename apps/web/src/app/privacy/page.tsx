'use client';

import Link from 'next/link';
import AuthHeading, { ICONS } from '@/components/auth/AuthHeading';
import SignupShell from '@/components/auth/SignupShell';

/**
 * Privacy Policy destination.
 *
 * The sign-up consent tick links here; without this route the link was a
 * 404, which is both a broken promise and a compliance problem - a consent
 * checkbox must not point at a page that does not exist.
 *
 * Body copy is a stub pending legal review.
 */
export default function PrivacyPage() {
  return (
    <SignupShell wide contained>
      <AuthHeading
        align="start"
        icon={ICONS.shield}
        title="Privacy Policy"
        subtitle="How we collect, use and protect your information."
      />

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-sm leading-relaxed text-slate-600 [scrollbar-width:thin]">
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
          Draft pending legal review. Final wording will replace this.
        </p>

          <section>
            <h2 className="mb-1 font-semibold text-slate-900">What we collect</h2>
            <p>Your name, email address, mobile number and the details you add to your profile. We do not sell your data.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-slate-900">Why we collect it</h2>
            <p>To create your account, verify it with a one-time code, and show your profile to other members where you have chosen to make it visible.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-slate-900">Your choices</h2>
            <p>You can complete your profile later, and you may request deletion of your account and associated data at any time.</p>
          </section>
      </div>

      <p className="mt-4 shrink-0 border-t border-slate-100 pt-3 text-center text-sm">
        <Link
          href="/signup"
          className="rounded font-semibold text-orange-700 underline-offset-4 hover:text-orange-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2"
        >
          &larr; Back to sign up
        </Link>
      </p>
    </SignupShell>
  );
}
