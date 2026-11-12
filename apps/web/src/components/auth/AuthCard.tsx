import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';

export interface AuthCardProps {
  /** Heading, e.g. `Create your I2HUB Account`. */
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

  /**
   * The visual — normally `<AuthVisual />` or an illustration.
   *
   *   - Tablet & desktop (>=768px): rendered inside the brand panel on the
   *     LEFT, with the form on the RIGHT.
   *   - Mobile (<768px): rendered INSIDE the card, under the subtitle.
   *
   * When omitted the screen stays a single centred card.
   */
  visual?: ReactNode;
  /** Optional heading rendered in the visual panel, above `visual`. */
  visualTitle?: string;
  /** Optional supporting line under `visualTitle`. */
  visualSubtitle?: string;

  /**
   * Optional row under the subtitle for switching to another kind of account
   * (see `AccountTypeSwitch`). Centred when the heading is centred.
   */
  accountSwitch?: ReactNode;
}

const WIDTH_CLASSES: Record<'sm' | 'md', string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
};

/**
 * Shared shell for every auth screen (sign in, sign up, OTP).
 *
 * Polished version: soft brand-tinted page background, a refined white form
 * card, and (when `visual` is passed) a navy brand panel on the LEFT with
 * the animation sitting on a white rounded tile so any Lottie colours stay
 * readable.
 *
 * Layout logic is unchanged: `min-h-screen` (never `h-screen`), the visual
 * shows in ONE place at a time (`md:hidden` card slot vs `hidden md:flex`
 * panel), and no `visual` keeps the single centred card.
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
  visual,
  visualTitle,
  visualSubtitle,
  accountSwitch,
}: AuthCardProps) {
  const centred = align === 'center';
  const split = visual !== undefined;

  return (
    <main className="min-h-screen w-full bg-gradient-to-br from-brand-mist via-white to-brand-mist">
      <div
        className={[
          'mx-auto w-full min-h-screen',
          split ? 'max-w-6xl md:grid md:grid-cols-2' : '',
        ].join(' ')}
      >
        {/* ---------------------------- FORM (right on desktop) ---------- */}
        <div className="flex min-w-0 items-center justify-center px-4 py-8 sm:px-6 md:px-8 md:py-12">
          <section
            className={`w-full ${WIDTH_CLASSES[width]} space-y-6 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_0_rgba(16,42,99,0.05),0_24px_48px_-20px_rgba(16,42,99,0.25)] sm:p-8`}
          >
            <div className={centred ? 'space-y-3 text-center' : 'space-y-3'}>
              <header
                className={
                  centred
                    ? 'flex flex-col items-center gap-3'
                    : 'flex items-center gap-3'
                }
              >
                <Link
                  href="/"
                  aria-label="I2HUB home"
                  className="flex shrink-0 items-center justify-center rounded-xl bg-white px-3 py-1.5 shadow-md shadow-brand-navy/15 ring-1 ring-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                >
                  <Image src="/iihub-wordmark-dark.png" alt="" width={145} height={40} priority className="h-9 w-auto" />
                </Link>
                <h1 className="font-heading text-xl font-extrabold tracking-tight text-brand-ink sm:text-2xl">
                  {title}
                </h1>
              </header>

              {subtitle ? (
                <p className="text-sm leading-relaxed text-slate-500">
                  {subtitle}
                </p>
              ) : null}

              {accountSwitch ? (
                <div className={centred ? 'flex justify-center' : undefined}>
                  {accountSwitch}
                </div>
              ) : null}
            </div>

            {alert}

            {/* Mobile only. On tablet and desktop this same node is
                rendered in the brand panel instead. */}
            {visual !== undefined ? (
              <div className="md:hidden">{visual}</div>
            ) : null}

            {children}

            {footerLinkLabel ? (
              <p className="border-t border-slate-100 pt-5 text-center text-sm text-slate-500">
                {footerPrompt ? <span>{footerPrompt} </span> : null}
                <Link
                  href={footerLinkHref ?? '#'}
                  className="font-semibold text-brand-navy underline-offset-4 transition-colors hover:text-brand-orange hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2 rounded"
                >
                  {footerLinkLabel}
                </Link>
              </p>
            ) : null}
          </section>
        </div>

        {/* ---------------------- VISUAL (left, tablet/desktop only) ----- */}
        {split ? (
          <aside className="relative m-4 hidden min-w-0 flex-col md:order-first items-center justify-center gap-8 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-navy via-brand-ink to-[#0a1b44] px-6 py-12 text-white md:flex md:px-10">
            {/* Decorative glows - purely visual. */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-orange/25 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-28 -left-24 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl"
            />

            <div className="relative w-full max-w-sm text-center">
              {visualTitle ? (
                <h2 className="font-heading text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  {visualTitle}
                </h2>
              ) : null}
              {visualSubtitle ? (
                <p className="mt-3 text-sm leading-relaxed text-white/75">
                  {visualSubtitle}
                </p>
              ) : null}
            </div>

            {/* White tile keeps the Lottie readable whatever its colours. */}
            <div className="relative w-full min-w-0 max-w-sm rounded-3xl bg-white p-4 shadow-2xl shadow-black/30 ring-1 ring-white/20">
              {visual}
            </div>
          </aside>
        ) : null}
      </div>
    </main>
  );
}