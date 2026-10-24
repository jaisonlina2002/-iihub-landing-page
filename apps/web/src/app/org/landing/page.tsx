'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import OrgPage, { VerifiedBadge } from '@/components/org/OrgPage';
import {
  OrgProfileError,
  getOrgProfile,
  signOutOrg,
  type OrgProfileView,
} from '@/lib/api/orgProfile';

/**
 * The organisation's own home (M2-4-12).
 *
 * Signed in as an organisation or institute admin, this is the page everyone
 * else on the platform sees at /company/<slug> or /institution/<slug>, plus
 * the parts only the admin gets: the Dashboard tab, Edit page and Sign out.
 *
 * Not signed in, it is still the post-sign-up destination: the "Domain
 * verified" message with a link to sign in. `/org/signup` sends people here
 * with `?name=` right after the email code, before they have a session.
 *
 * `useSearchParams` needs a Suspense boundary, so the part that reads the
 * query string is nested inside one.
 */

/** Shown to someone with no session: the sign-up success message. */
function GuestView() {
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
            <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-900">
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
            <Link href="/" className="block text-center text-xs text-slate-500">
              <span className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline">Back to home</span>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}

function LandingContent() {
  const router = useRouter();
  const [view, setView] = useState<OrgProfileView | null>(null);
  const [state, setState] = useState<'loading' | 'guest' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    getOrgProfile()
      .then((data) => {
        if (cancelled) return;
        setView(data);
        setState('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // Not signed in, or not an organisation account: the sign-up message.
        const status = error instanceof OrgProfileError ? error.status : undefined;
        setState(status === 401 || status === 403 ? 'guest' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function signOut() {
    await signOutOrg();
    router.push('/org/login');
  }

  if (state === 'loading') return null;
  if (state === 'ready' && view) {
    return (
      <OrgPage
        page={view}
        manage={{
          status: view.status,
          statusReason: view.statusReason,
          completeness: view.completeness,
          onSignOut: signOut,
        }}
      />
    );
  }
  return <GuestView />;
}

export default function OrgLandingPage() {
  return (
    <Suspense fallback={null}>
      <LandingContent />
    </Suspense>
  );
}
