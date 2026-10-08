import Link from 'next/link';
import type { ReactNode } from 'react';

export interface AuthCardProps {
  /** Heading, e.g. `Sign In to IIHub`. */
  title: string;
  /** One supporting line under the heading. */
  subtitle?: string;
  /** Slot rendered above the form — used for the session-expired banner. */
  alert?: ReactNode;
  /** The form itself. */
  children: ReactNode;
  /** Leading text of the footer line, e.g. `New to IIHub?`. */
  footerPrompt?: string;
  /** Footer link label. Omit to hide the footer line entirely. */
  footerLinkLabel?: string;
  /** Footer link target, e.g. `/signup`. */
  footerLinkHref?: string;
}

/**
 * Shared shell for every auth screen (sign in, sign up, OTP).
 *
 * It owns the page background, the vertical centring and the card markup so
 * the three screens are visually identical. Children are rendered where the
 * prototype keeps its form fields, between the subtitle and the footer link.
 */
export default function AuthCard({
  title,
  subtitle,
  alert,
  children,
  footerPrompt,
  footerLinkLabel,
  footerLinkHref,
}: AuthCardProps) {
  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-slate-50 px-4 py-10 sm:px-6">
      <section className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <header className="flex items-center gap-2">
          <span className="flex items-center justify-center rounded-lg bg-slate-900 p-1.5 text-xs font-black">
            <span className="text-[#FF9933]">I</span>
            <span className="text-white">I</span>
            <span className="text-[#128807]">H</span>
          </span>
          <h1 className="text-sm font-extrabold text-slate-900">{title}</h1>
        </header>

        {subtitle ? (
          <p className="text-xs leading-relaxed text-slate-500">{subtitle}</p>
        ) : null}

        {alert}

        {children}

        {footerLinkLabel ? (
          <p className="text-center text-[10px] text-slate-500">
            {footerPrompt ? <span>{footerPrompt} </span> : null}
            <Link
              href={footerLinkHref ?? '#'}
              className="font-bold text-indigo-600 hover:underline"
            >
              {footerLinkLabel}
            </Link>
          </p>
        ) : null}
      </section>
    </main>
  );
}
