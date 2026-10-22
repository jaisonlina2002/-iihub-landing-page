'use client';

import Link from 'next/link';
import AuthHeading, { ICONS } from '@/components/auth/AuthHeading';
import SignupShell from '@/components/auth/SignupShell';

/**
 * Terms & Conditions destination.
 *
 * The sign-up consent tick links here; without this route the link was a
 * 404, which is both a broken promise and a compliance problem - a consent
 * checkbox must not point at a page that does not exist.
 *
 * Body copy is a stub pending legal review.
 */
export default function TermsPage() {
  return (
    <SignupShell wide contained>
      <AuthHeading
        align="start"
        icon={ICONS.doc}
        title="Terms & Conditions"
        subtitle="The rules for using Indian Innovators Hub."
      />

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-sm leading-relaxed text-slate-600 [scrollbar-width:thin]">
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
          Draft pending legal review. Final wording will replace this.
        </p>

          <section>
            <h2 className="mb-1 font-semibold text-slate-900">Your account</h2>
            <p>You are responsible for the information you provide and for keeping your password and verification codes private. One person, one account.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-slate-900">Acceptable use</h2>
            <p>Share only work you have the right to share, represent your skills and credentials honestly, and treat other members with respect.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-slate-900">Verification and tokens</h2>
            <p>Projects and credentials can be verified by the platform or by trusted members. Tokens and badges reflect that verification and may change if it is withdrawn.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-slate-900">Ending your account</h2>
            <p>You can stop using I2Hub or ask us to delete your account at any time. We may suspend accounts that break these terms.</p>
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
