import Link from 'next/link';
import type { ReactNode } from 'react';
import AccountTypeSwitch, { type AuthMode } from './AccountTypeSwitch';
import AuthAnimation from './AuthAnimation';
import { LogoMark } from './LoginView';

interface OrgAuthShellProps {
  mode: AuthMode;
  title: string;
  subtitle: string;
  footerPrompt: string;
  footerLinkLabel: string;
  footerLinkHref: string;
  children: ReactNode;
}

const HERO_SUBTITLE =
  'Register your organisation or institute, verify your team and projects, and grow with innovators across India.';

/**
 * Split-screen shell for the organisation door: the same layout as the member
 * sign-in (brand panel on the left, form on the right) with the business-team
 * animation in the brand panel.
 */
export default function OrgAuthShell({
  mode,
  title,
  subtitle,
  footerPrompt,
  footerLinkLabel,
  footerLinkHref,
  children,
}: OrgAuthShellProps) {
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

        <div className="relative flex items-center gap-3">
          <LogoMark />
          <span className="font-heading text-lg font-bold tracking-tight text-brand-navy">
            Indian Innovators Hub
          </span>
        </div>

        <div className="relative mt-10 max-w-lg">
          <h2 className="font-heading text-4xl font-extrabold leading-[1.1] tracking-tight xl:text-5xl">
            Build trust{' '}
            <span className="text-brand-orange">as a team</span>
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600">{HERO_SUBTITLE}</p>
        </div>

        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0">
            <AuthAnimation animation="business-team" fill />
          </div>
        </div>
      </aside>

      <section className="flex min-h-screen items-center justify-center bg-gradient-to-br from-white via-white to-brand-mist px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <LogoMark />
            <span className="font-heading text-lg font-bold tracking-tight text-slate-900">
              Indian Innovators Hub
            </span>
          </div>

          <div className="space-y-3">
            <h1 className="font-heading text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              {title}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 sm:text-base">{subtitle}</p>
            <AccountTypeSwitch current="organisation" mode={mode} />
          </div>

          <div className="mt-8">{children}</div>

          <p className="mt-8 border-t border-slate-100 pt-6 text-center text-sm text-slate-500">
            {footerPrompt}{' '}
            <Link
              href={footerLinkHref}
              className="rounded font-semibold text-orange-700 underline-offset-4 transition-colors hover:text-orange-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2"
            >
              {footerLinkLabel}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
