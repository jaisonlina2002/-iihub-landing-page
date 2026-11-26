'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import AppShell from '@/shared/layout/AppShell';

import AuthHeading, { ICONS } from './AuthHeading';
import LegalBack from './LegalBack';
import SignupShell from './SignupShell';
import { acceptTermsAndReturn } from '../useAcceptedTerms';

export interface LegalSection {
  heading: string;
  /** One paragraph, or several shown one under another. */
  body: string | readonly string[];
}

interface LegalPageProps {
  current: 'privacy' | 'terms';
  title: string;
  subtitle: string;
  /** Version and date of this text, shown under the draft notice. */
  version?: string;
  sections: readonly LegalSection[];
  /**
   * Where the reader came from. "settings" shows the same text inside the signed-in
   * app (with a way back to Settings) instead of the sign-up layout.
   */
  from?: 'settings';
  /** Terms only: show an Accept action that ticks the sign-up form's checkbox. */
  acceptTerms?: boolean;
}

const TABS = [
  { key: 'privacy', label: 'Privacy Policy', href: '/privacy' },
  { key: 'terms', label: 'Terms & Conditions', href: '/terms' },
] as const;

/** Reads `?from=` off a legal page's props; anything but "settings" is the sign-up view. */
export const legalFrom = (searchParams?: { from?: string | string[] }): 'settings' | undefined =>
  searchParams?.from === 'settings' ? 'settings' : undefined;

/**
 * Shared layout for the Privacy Policy and Terms & Conditions pages: a
 * Privacy | Terms toggle, a draft notice, and numbered sections. It is the one
 * copy of the text for both places that link to it: the sign-up consent tick
 * (the sign-up layout, where only the text area scrolls) and Settings (inside
 * the app shell, where the page scrolls and Back returns to Settings).
 */
export default function LegalPage({
  current,
  title,
  subtitle,
  version,
  sections,
  from,
  acceptTerms = false,
}: LegalPageProps) {
  const router = useRouter();
  const embedded = from === 'settings';
  const query = embedded ? '?from=settings' : '';

  function handleAccept() {
    acceptTermsAndReturn();
    if (window.opener) {
      window.close();
      return;
    }
    if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) {
      router.back();
    } else {
      router.push('/signup');
    }
  }

  const tabs = (
    <nav
      aria-label="Legal pages"
      className="mx-auto mb-4 grid w-full max-w-sm shrink-0 grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
    >
      {TABS.map((tab) =>
        tab.key === current ? (
          <span
            key={tab.key}
            aria-current="page"
            className="whitespace-nowrap rounded-lg bg-white px-2 py-2 text-center text-xs font-semibold text-slate-900 sm:px-3 sm:text-sm shadow-sm ring-1 ring-slate-900/5"
          >
            {tab.label}
          </span>
        ) : (
          <Link
            key={tab.key}
            href={`${tab.href}${query}`}
            className="whitespace-nowrap rounded-lg px-2 py-2 text-center text-xs font-semibold text-slate-500 sm:px-3 sm:text-sm transition-colors hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
          >
            {tab.label}
          </Link>
        ),
      )}
    </nav>
  );

  const text = (
    <>
      <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-center text-xs font-medium text-amber-800">
        Draft pending legal review. Final wording will replace this.
      </p>
      {version ? (
        <p className="mb-3 text-center text-xs font-medium text-slate-500">{version}</p>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2">
        {sections.map((section, index) => (
          <section
            key={section.heading}
            className="flex gap-2.5 rounded-xl border border-slate-100 bg-brand-mist/70 p-3 shadow-sm"
          >
            <span
              aria-hidden="true"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-navy text-xs font-bold text-white"
            >
              {index + 1}
            </span>
            <div className="min-w-0">
              <h2 className="font-heading text-[13px] font-bold text-slate-900">
                {section.heading}
              </h2>
              {(typeof section.body === 'string' ? [section.body] : section.body).map(
                (paragraph) => (
                  <p
                    key={paragraph}
                    className="mt-1 text-xs leading-relaxed text-slate-600"
                  >
                    {paragraph}
                  </p>
                ),
              )}
            </div>
          </section>
        ))}
      </div>
    </>
  );

  if (embedded) {
    return (
      <AppShell>
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
          <Link
            href="/settings#help-legal"
            className="inline-flex items-center gap-1.5 rounded text-sm font-bold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" /> Back to settings
          </Link>
          <article className="mt-4 rounded-3xl border border-line bg-white p-5 shadow-card sm:p-8">
            <h1 className="font-heading text-2xl font-bold text-ink">{title}</h1>
            <p className="mb-5 mt-1 text-[15px] text-muted">{subtitle}</p>
            {tabs}
            {text}
          </article>
        </div>
      </AppShell>
    );
  }

  return (
    <SignupShell extraWide contained>
      <AuthHeading
        icon={current === 'privacy' ? ICONS.shield : ICONS.doc}
        title={title}
        subtitle={subtitle}
      />
      {tabs}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-1">{text}</div>
      <div className="mt-4 flex shrink-0 flex-col items-stretch gap-3 border-t border-slate-100 pt-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <LegalBack />
        {acceptTerms ? (
          <button
            type="button"
            onClick={handleAccept}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-orange-700 px-5 font-bold text-white shadow-sm transition-colors hover:bg-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:ring-brand-orange"
          >
            Accept &amp; continue
          </button>
        ) : null}
      </div>
    </SignupShell>
  );
}
