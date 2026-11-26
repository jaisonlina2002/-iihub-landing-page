'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import OrgPage from '@/features/organization/components/OrgPage';
import { OrgPageSkeleton } from '@/shared/layout/PageSkeletons';
import {
  OrgProfileError,
  getOrgProfile,
  signOutOrg,
  type OrgProfileView,
} from '@/features/organization/api/orgProfile';

/**
 * The organisation's own home (M2-4-12).
 *
 * Signed in as an organisation or institute admin, this is the page everyone
 * else on the platform sees at /company/<slug> or /institution/<slug>, plus
 * the parts only the admin gets: the Dashboard tab, Edit page and Sign out.
 *
 * Not signed in, it shows a prompt to sign in. A new organisation arrives
 * here from `/otp` once the work-email code is verified, already signed in.
 */

/**
 * Shown to someone with no session. It says nothing about verification: a
 * person only gets here by opening the address without signing in (their
 * session ended, or they followed an old link). New organisations go through
 * /org/signup and /otp, and arrive here already signed in.
 */
function GuestView() {
  return (
    <main className="min-h-screen w-full bg-slate-50">
      <div className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-4 py-10">
        <section className="w-full space-y-6 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-[0_1px_2px_0_rgba(15,23,42,0.04),0_16px_40px_-16px_rgba(15,23,42,0.18)] sm:p-8">
          <span className="mx-auto flex items-center justify-center rounded-lg bg-white px-3 py-1.5 ring-1 ring-slate-200">
            <Image src="/iihub-wordmark-dark.png" alt="I2HUB" width={145} height={40} priority className="h-9 w-auto" />
          </span>

          <div className="space-y-2">
            <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">
              Sign in to your organisation
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              Sign in with your organisation account to manage your page. If
              you have not registered yet, register first and confirm your work
              email with the code we send you.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <Link
              href="/org/login"
              className="flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-500/30 transition-all hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 active:scale-[0.99]"
            >
              Continue to organisation sign in
            </Link>
            <Link
              href="/org/signup"
              className="block text-center text-sm font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              Register your organisation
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
    router.replace('/org/login');
  }

  if (state === 'loading') return <OrgPageSkeleton />;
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
  return <LandingContent />;
}
