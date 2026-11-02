import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoMark } from './LoginView';
import { MESH_BG, MeshOrbs } from './MeshBackground';
import BrandName from './BrandName';

interface SignupShellProps {
  children: ReactNode;
  /** Leading text of the footer line, e.g. `Already have an account?`. */
  footerPrompt?: string;
  footerLinkLabel?: string;
  footerLinkHref?: string;
  /** Wider card, for the longer profile forms. */
  wide?: boolean;
  /** Even wider (legal pages). Takes precedence over `wide`. */
  extraWide?: boolean;
  /**
   * Keep the card inside the viewport: the card never grows past the screen,
   * so its children decide what scrolls (the page itself stays still).
   */
  contained?: boolean;
  /**
   * Decoration drawn on the page background, behind the card (for example a
   * large animation beside it). Hidden below the `lg` breakpoint, where there
   * is no room beside the card.
   */
  backdrop?: ReactNode;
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
  wide = false,
  extraWide = false,
  contained = false,
  backdrop,
}: SignupShellProps) {
  return (
    <main
      className={`relative flex w-full flex-col overflow-hidden ${contained ? 'h-dvh' : 'min-h-dvh'} ${MESH_BG} px-4 py-3 sm:px-6`}
    >
      <MeshOrbs />

      {backdrop ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden lg:block">
          {backdrop}
        </div>
      ) : null}

      <Link
        href="/"
        className="relative flex w-fit items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
        aria-label="I2Hub home"
      >
        <LogoMark />
        <span className="font-heading text-lg font-bold tracking-tight">
          <BrandName />
        </span>
      </Link>

      <div className="relative flex min-h-0 flex-1 items-center justify-center py-2">
        <section
          className={`w-full ${extraWide ? 'max-w-4xl' : wide ? 'max-w-2xl' : 'max-w-md'} rounded-3xl bg-white p-5 shadow-[0_30px_70px_-25px_rgba(16,42,99,0.45)] ring-1 ring-slate-900/5 sm:p-6 ${
            contained ? 'flex max-h-[calc(100dvh-5.5rem)] flex-col' : ''
          }`}
        >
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
