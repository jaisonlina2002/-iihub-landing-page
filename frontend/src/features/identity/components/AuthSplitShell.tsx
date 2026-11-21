import Link from 'next/link';
import type { ReactNode } from 'react';
import AccountTypeSwitch, { type AccountType, type AuthMode } from './AccountTypeSwitch';
import { LogoMark } from './LoginView';
import BrandName from './BrandName';

interface AuthSplitShellProps {
  /** Which kind of account this page is for (selects the toggle option). Omit to hide the toggle. */
  current?: AccountType;
  mode?: AuthMode;
  title: string;
  subtitle: string;
  /** Headline in the brand panel; wrap the accent words in `<Accent>`. */
  heroTitle: ReactNode;
  heroSubtitle: string;
  /** The animation shown in the brand panel; it fills the space it is given. */
  visual: ReactNode;
  footerPrompt?: string;
  footerLinkLabel?: string;
  footerLinkHref?: string;
  children: ReactNode;
}

/** The orange accent words of a brand-panel headline. */
export function Accent({ children }: { children: ReactNode }) {
  return <span className="text-brand-orange">{children}</span>;
}

/**
 * Split-screen shell for the organisation sign-in and every sign-up screen:
 * a light brand panel with an animation on the left, the form on the right,
 * and the Individual | Organization toggle under the heading. On phones and
 * tablets the brand panel is hidden and a small brand header leads instead.
 */
export default function AuthSplitShell({
  current,
  mode = 'signin',
  title,
  subtitle,
  heroTitle,
  heroSubtitle,
  visual,
  footerPrompt,
  footerLinkLabel,
  footerLinkHref,
  children,
}: AuthSplitShellProps) {
  return (
    <main className="min-h-screen w-full bg-white lg:grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-[linear-gradient(135deg,#eaf2ff_0%,#dbe8ff_45%,#c9dcfb_100%)] px-12 py-10 text-slate-900 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col xl:px-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[radial-gradient(closest-side,rgba(255,153,51,0.22),transparent)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-24 h-[28rem] w-[28rem] rounded-full bg-[radial-gradient(closest-side,rgba(11,82,189,0.22),transparent)]"
        />

        <Link
          href="/"
          aria-label="I2HUB home"
          className="relative flex w-fit items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
        >
          <LogoMark />
          <span className="font-heading text-lg font-bold tracking-tight">
            <BrandName />
          </span>
        </Link>

        <div className="relative mt-10 max-w-lg">
          <h2 className="font-heading text-4xl font-extrabold leading-[1.1] tracking-tight xl:text-5xl">
            {heroTitle}
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600">{heroSubtitle}</p>
        </div>

        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0">
            {visual}
          </div>
        </div>
      </aside>

      <section className="flex min-h-screen items-center justify-center bg-gradient-to-br from-white via-white to-brand-mist px-5 py-6 sm:px-10">
        <div className="w-full max-w-md">
          <Link
            href="/"
            aria-label="I2HUB home"
            className="mb-8 flex w-fit items-center gap-3 rounded-xl lg:hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
          >
            <LogoMark />
            <span className="font-heading text-lg font-bold tracking-tight">
              <BrandName />
            </span>
          </Link>

          <div className="space-y-3">
            <h1 className="font-heading text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              {title}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 sm:text-base">{subtitle}</p>
            {current ? <AccountTypeSwitch current={current} mode={mode} /> : null}
          </div>

          <div className="mt-8">{children}</div>

          {footerLinkLabel ? (
          <p className="mt-8 border-t border-slate-100 pt-6 text-center text-sm text-slate-500">
            {footerPrompt}{' '}
            <Link
              href={footerLinkHref ?? '#'}
              className="rounded font-semibold text-orange-700 underline-offset-4 transition-colors hover:text-orange-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2"
            >
              {footerLinkLabel}
            </Link>
          </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}
