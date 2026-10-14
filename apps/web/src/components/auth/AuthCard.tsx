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

  /* --------------------------------------------------------------------- *
   * Split (two-column) layout                                             *
   * --------------------------------------------------------------------- */

  /**
   * The visual — normally `<AuthVisual />` or an illustration.
   *
   * It is shown in ONE place at a time, never both at once:
   *
   *   - **Tablet & desktop (>=768px):** rendered inside a panel on the
   *     RIGHT, with the form on the LEFT.
   *   - **Mobile (<768px):** rendered INSIDE the card, directly under the
   *     subtitle and above the form — the exact slot the original
   *     single-card design used.
   *
   * When omitted the screen stays a single centred card with no visual at
   * all, which is what the OTP, Welcome, Privacy and Profile Setup screens
   * want.
   */
  visual?: ReactNode;
  /** Optional heading rendered in the visual panel, above `visual`. */
  visualTitle?: string;
  /** Optional supporting line under `visualTitle`. */
  visualSubtitle?: string;
}

const WIDTH_CLASSES: Record<'sm' | 'md', string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
};

/**
 * Shared shell for every auth screen (sign in, sign up, OTP).
 *
 * It owns the page background, the responsive frame and the card markup so
 * the screens share one theme. Children are rendered where the prototype
 * keeps its form fields, between the subtitle and the footer link.
 *
 * Passing `visual` turns on the split layout: on tablet and desktop the form
 * sits on the left with the visual in a panel on the right; below 768px the
 * panel disappears and the same visual renders INSIDE the card, in the slot
 * the original single-card design used. Passing nothing keeps the original
 * single centred card, so the screens that have no visual are unaffected.
 *
 * The page is sized with `min-h-screen`, never `h-screen` or
 * `overflow-hidden`, so a form taller than the viewport still scrolls.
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
}: AuthCardProps) {
  const centred = align === 'center';
  const split = visual !== undefined;

  return (
    <main className="min-h-screen w-full bg-slate-50">
      <div
        className={[
          'mx-auto w-full min-h-screen',
          // max-w-6xl caps the split frame; the single-card case stays
          // unconstrained so the card itself controls its own width.
          split ? 'max-w-6xl md:grid md:grid-cols-2' : '',
        ].join(' ')}
      >
        {/* ---------------------------- FORM (left / top) ---------------- */}
        <div className="flex min-w-0 items-center justify-center px-4 py-8 sm:px-6 md:px-8 md:py-12">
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
                <p className="text-sm leading-relaxed text-slate-500">
                  {subtitle}
                </p>
              ) : null}
            </div>

            {alert}

            {/* Mobile only. On tablet and desktop this same node is
                rendered in the side panel further down instead, so the card
                carries nothing but the form. `md:hidden` and the panel's
                `hidden md:flex` are the two halves of that either/or. */}
            {visual !== undefined ? (
              <div className="md:hidden">{visual}</div>
            ) : null}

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
        </div>

        {/* ---------------------- VISUAL (right, tablet/desktop only) ---- */}
        {split ? (
          <aside className="hidden min-w-0 flex-col items-center justify-center gap-7 border-l border-slate-200 bg-slate-50 px-6 py-12 md:flex md:px-10">
            <div className="w-full max-w-sm text-center">
              {visualTitle ? (
                <h2 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                  {visualTitle}
                </h2>
              ) : null}
              {visualSubtitle ? (
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {visualSubtitle}
                </p>
              ) : null}
            </div>

            {/* `min-w-0` + a full-width child keeps the animation inside the
                column, so nothing can push the page sideways. */}
            <div className="w-full min-w-0">{visual}</div>
          </aside>
        ) : null}
      </div>
    </main>
  );
}
