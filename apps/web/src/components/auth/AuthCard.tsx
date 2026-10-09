import Link from 'next/link';
import type { ReactNode } from 'react';

export interface AuthCardProps {
  /** Heading, e.g. `Create your IIHub Account`. */
  title: string;
  /** One supporting line under the heading. */
  subtitle?: string;
  /** Slot rendered above the form — used for banners. */
  alert?: ReactNode;
  /** The form itself. */
  children: ReactNode;
  /** Leading text of the footer line, e.g. `Already have an account?`. */
  footerPrompt?: string;
  /** Footer link label. Omit to hide the footer line entirely. */
  footerLinkLabel?: string;
  /** Footer link target, e.g. `/login`. */
  footerLinkHref?: string;
  /**
   * Heading alignment. `start` is the sign-in treatment; sign-up uses
   * `center` so the two screens read differently at a glance. Defaults to
   * `start`, which is what the sign-in screen passes.
   */
  align?: 'start' | 'center';
  /**
   * Card width. `sm` (384px) is the sign-in card; `md` (448px) gives the
   * longer registration form room to breathe. Defaults to `sm`.
   */
  width?: 'sm' | 'md';
}

const WIDTH_CLASSES: Record<'sm' | 'md', string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
};

/**
 * Shared shell for every auth screen (sign in, sign up, OTP).
 *
 * It owns the page background, the vertical centring and the card markup so
 * the screens share one theme. Children are rendered where the prototype
 * keeps its form fields, between the subtitle and the footer link.
 *
 * `align` and `width` are optional and default to the sign-in rendering, so
 * the sign-in screen can keep passing only the original props.
 */
export default function AuthCard({
  title,
  subtitle,
  alert,
  children,
  footerPrompt,
  footerLinkLabel,
  footerLinkHref,
  align = 'start',
  width = 'sm',
}: AuthCardProps) {
  const centred = align === 'center';

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-slate-50 px-4 py-8 sm:px-6 sm:py-12">
      <section
        className={`w-full ${WIDTH_CLASSES[width]} space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_0_rgba(15,23,42,0.04),0_16px_40px_-16px_rgba(15,23,42,0.18)] sm:p-7`}
      >
        <div className={centred ? 'space-y-2.5 text-center' : 'space-y-3'}>
          <header
            className={
              centred
                ? 'flex flex-col items-center gap-2.5'
                : 'flex items-center gap-2.5'
            }
          >
            <span className="flex items-center justify-center rounded-lg bg-slate-900 p-2 text-sm font-black">
              <span className="text-[#FF9933]">I</span>
              <span className="text-white">I</span>
              <span className="text-[#128807]">H</span>
            </span>
            <h1 className="font-heading text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              {title}
            </h1>
          </header>

          {subtitle ? (
            <p className="text-sm leading-relaxed text-slate-500">{subtitle}</p>
          ) : null}
        </div>

        {alert}

        {children}

        {footerLinkLabel ? (
          <p className="text-center text-xs text-slate-500">
            {footerPrompt ? <span>{footerPrompt} </span> : null}
            <Link
              href={footerLinkHref ?? '#'}
              className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              {footerLinkLabel}
            </Link>
          </p>
        ) : null}
      </section>
    </main>
  );
}
