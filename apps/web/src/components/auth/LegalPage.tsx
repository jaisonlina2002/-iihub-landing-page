'use client';

import Link from 'next/link';
import AuthHeading, { ICONS } from './AuthHeading';
import SignupShell from './SignupShell';

export interface LegalSection {
  heading: string;
  body: string;
}

interface LegalPageProps {
  current: 'privacy' | 'terms';
  title: string;
  subtitle: string;
  sections: readonly LegalSection[];
}

const TABS = [
  { key: 'privacy', label: 'Privacy Policy', href: '/privacy' },
  { key: 'terms', label: 'Terms & Conditions', href: '/terms' },
] as const;

/**
 * Shared layout for the Privacy Policy and Terms & Conditions pages: a
 * Privacy | Terms toggle, a draft notice, and numbered sections. Only the
 * text area scrolls, so the page itself stays still.
 *
 * Body copy is a stub pending legal review. The sign-up consent tick links
 * here; a consent checkbox must not point at a page that does not exist.
 */
export default function LegalPage({
  current,
  title,
  subtitle,
  sections,
}: LegalPageProps) {
  return (
    <SignupShell extraWide contained>
      <AuthHeading
        icon={current === 'privacy' ? ICONS.shield : ICONS.doc}
        title={title}
        subtitle={subtitle}
      />

      <nav
        aria-label="Legal pages"
        className="mx-auto mb-4 grid w-full max-w-sm shrink-0 grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
      >
        {TABS.map((tab) =>
          tab.key === current ? (
            <span
              key={tab.key}
              aria-current="page"
              className="rounded-lg bg-white px-3 py-2 text-center text-sm font-semibold text-slate-900 shadow-sm ring-1 ring-slate-900/5"
            >
              {tab.label}
            </span>
          ) : (
            <Link
              key={tab.key}
              href={tab.href}
              className="rounded-lg px-3 py-2 text-center text-sm font-semibold text-slate-500 transition-colors hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
            >
              {tab.label}
            </Link>
          ),
        )}
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-1 [scrollbar-width:thin]">
        <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-center text-xs font-medium text-amber-800">
          Draft pending legal review. Final wording will replace this.
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
        {sections.map((section, index) => (
          <section
            key={section.heading}
            className="flex gap-3 rounded-2xl border border-slate-100 bg-brand-mist/70 p-4 shadow-sm"
          >
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-navy text-xs font-bold text-white"
            >
              {index + 1}
            </span>
            <div className="min-w-0">
              <h2 className="font-heading text-sm font-bold text-slate-900">
                {section.heading}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                {section.body}
              </p>
            </div>
          </section>
        ))}
        </div>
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
