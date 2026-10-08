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
    <main className="flex min-h-screen w-full items-center justify-center bg-slate-50 px-4 py-10 sm:px-6">
      <section
        className={`w-full ${WIDTH_CLASSES[width]} space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl`}
      >
        <div className={centred ? 'space-y-3 text-center' : 'space-y-4'}>
          <header
            className={
              centred
                ? 'flex flex-col items-center gap-2'
                : 'flex items-center gap-2'
            }
          >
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
        </div>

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
