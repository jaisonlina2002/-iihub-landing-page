import Link from 'next/link';
import type { ReactNode } from 'react';
import { LoginBackdrop } from './LoginHero';
import { LogoMark } from './LoginView';

interface SignupShellProps {
  children: ReactNode;
  /** Leading text of the footer line, e.g. `Already have an account?`. */
  footerPrompt?: string;
  footerLinkLabel?: string;
  footerLinkHref?: string;
}

/**
 * Sign-up page frame: the brand-blue backdrop with one white card centred on
 * it. There is no side panel; each step of the flow is its own screen inside
 * the card, and the card is compact enough that the page does not scroll on a
 * normal desktop or phone.
 */
export default function SignupShell({
  children,
  footerPrompt,
  footerLinkLabel,
  footerLinkHref,
}: SignupShellProps) {
  return (
    <main className="relative flex min-h-dvh w-full flex-col overflow-hidden bg-[linear-gradient(135deg,#0b52bd_0%,#013C88_36%,#082760_68%,#041433_100%)] px-4 py-3 sm:px-6">
      <LoginBackdrop />

      <Link
        href="/"
        className="relative flex w-fit items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
        aria-label="I2Hub home"
      >
        <LogoMark />
        <span className="font-heading text-lg font-bold tracking-tight text-white">
          Indian Innovators Hub
        </span>
      </Link>

      <div className="relative flex flex-1 items-center justify-center py-2">
        <section className="w-full max-w-md rounded-3xl bg-white p-5 shadow-[0_30px_80px_-20px_rgba(2,12,48,0.7)] ring-1 ring-white/40 sm:p-6">
          {children}

          {footerLinkLabel ? (
            <p className="mt-4 border-t border-slate-100 pt-3 text-center text-sm text-slate-500">
              {footerPrompt ? <span>{footerPrompt} </span> : null}
              <Link
                href={footerLinkHref ?? '#'}
                className="rounded font-semibold text-orange-700 underline-offset-4 transition-colors hover:text-orange-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2"
              >
                {footerLinkLabel}
              </Link>
            </p>
          ) : null}
        </section>
      </div>
    </main>
  );
}
