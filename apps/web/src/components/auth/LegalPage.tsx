'use client';

import Link from 'next/link';
import AuthHeading, { ICONS } from './AuthHeading';
import LegalBack from './LegalBack';
import SignupShell from './SignupShell';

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
  version,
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
              className="whitespace-nowrap rounded-lg bg-white px-2 py-2 text-center text-xs font-semibold text-slate-900 sm:px-3 sm:text-sm shadow-sm ring-1 ring-slate-900/5"
            >
              {tab.label}
            </span>
          ) : (
            <Link
              key={tab.key}
              href={tab.href}
              className="whitespace-nowrap rounded-lg px-2 py-2 text-center text-xs font-semibold text-slate-500 sm:px-3 sm:text-sm transition-colors hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
            >
              {tab.label}
            </Link>
          ),
        )}
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-1">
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
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-navy text-[11px] font-bold text-white"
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
      </div>

      <div className="mt-4 shrink-0 border-t border-slate-100 pt-3 text-center text-sm">
        <LegalBack />
      </div>
    </SignupShell>
  );
}
