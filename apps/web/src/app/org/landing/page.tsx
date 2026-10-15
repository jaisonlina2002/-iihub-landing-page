'use client';

import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';

/**
 * Minimal organisation landing view (M2-4-12).
 *
 * This is the post-verification destination: after `/org/signup` the
 * administrator is routed here and sees the "Domain verified" status label
 * the task asks for. It is intentionally small - it exists to close the
 * onboarding loop, not to be the organisation dashboard, which arrives in a
 * later milestone.
 *
 * `useSearchParams` needs a Suspense boundary, so the component that reads
 * the query string is nested inside one rather than at the top level.
 */

/** Green "done" chip. `role="status"` because it is news, not an action. */
function VerifiedBadge() {
  return (
    <span
      role="status"
      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
        <path
          fillRule="evenodd"
          d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.3 3.3 6.8-6.8a1 1 0 0 1 1.4 0Z"
          clipRule="evenodd"
        />
      </svg>
      Domain verified
    </span>
  );
}

function LandingContent() {
  const params = useSearchParams();

  const name = params.get('name')?.trim() ?? '';
  const resendFailed = params.get('resend') === '1';

  return (
    <main className="min-h-screen w-full bg-slate-50">
      <div className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-4 py-10">
        <section className="w-full space-y-6 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-[0_1px_2px_0_rgba(15,23,42,0.04),0_16px_40px_-16px_rgba(15,23,42,0.18)] sm:p-8">
          <span className="mx-auto flex items-center justify-center rounded-lg bg-slate-900 p-2 text-sm font-black">
            <span className="text-[#FF9933]">I</span>
            <span className="text-white">I</span>
            <span className="text-[#128807]">H</span>
          </span>

          <div className="flex justify-center">
            <VerifiedBadge />
          </div>

          <div className="space-y-2">
            <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">
              {name ? `Welcome, ${name}` : 'Your organisation is ready'}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              Your email domain has been verified. Your team can now publish
              projects under this organisation and appear on its roll.
            </p>
          </div>

          {resendFailed ? (
            <p
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-900"
            >
              We could not send your verification email. You can request
              another one once you sign in.
            </p>
          ) : null}

          <div className="space-y-3 pt-2">
            <Link
              href="/org/login"
              className="flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-500/30 transition-all hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 active:scale-[0.99]"
            >
              Continue to organisation sign in
            </Link>

            <Link
              href="/"
              className="block text-center text-xs text-slate-500"
            >
              <span className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline">
                Back to home
              </span>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function OrgLandingPage() {
  return (
    <Suspense fallback={null}>
      <LandingContent />
    </Suspense>
  );
}
