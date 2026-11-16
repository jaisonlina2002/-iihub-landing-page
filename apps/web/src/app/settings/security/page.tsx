'use client';

import { ChevronLeft, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import AppShell from '@/components/app/AppShell';
import { SignInSecurityPanel } from '@/components/settings/SignInSecurityPanel';
import { fetchCreditState, type CreditState } from '@/lib/posts/credits';

/**
 * Settings > Sign-in & security (M2-6-18B).
 *
 * One page that says where the person is signed in, what has happened
 * recently, and what they can do about it - the page the prototype of
 * LinkedIn, Google and Microsoft have, and the entry point for "This wasn't
 * me" and "Secure my account".
 */
export default function SignInSecurityPage() {
  const [credit, setCredit] = useState<CreditState>({ status: 'loading' });

  // Once, on mount. (Called during render, each answer re-rendered the page
  // and asked again: an endless stream of requests.)
  useEffect(() => {
    let cancelled = false;
    fetchCreditState()
      .then((state) => !cancelled && setCredit(state))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const balance = credit.status === 'ready' ? credit.summary.balance : null;

  return (
    <AppShell credits={balance}>
      <div className="mx-auto max-w-[880px] px-4 py-6 sm:px-6">
        <nav aria-label="Breadcrumb" className="mb-4 text-[15px] font-medium text-muted">
          <Link href="/settings" className="inline-flex items-center gap-1 hover:text-ink">
            <ChevronLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            Settings
          </Link>{' '}
          <span aria-hidden="true" className="mx-1.5 text-[#b8bfd6]">/</span>
          <span className="font-bold text-primary">Sign-in &amp; security</span>
        </nav>

        <div className="mb-5 flex items-start gap-3.5">
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#e8f0ff] text-[#2b4a7d]">
            <ShieldCheck className="h-6 w-6" strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <h1 className="font-heading text-2xl font-bold leading-tight text-ink">Sign-in &amp; security</h1>
            <p className="mt-1 text-sm text-muted">
              Where you are signed in, what has happened lately, and what you can do about it.
            </p>
          </div>
        </div>

        <SignInSecurityPanel />
      </div>
    </AppShell>
  );
}
