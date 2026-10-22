import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Account-type badges for the sign-in and sign-up screens.
 *
 * There are three kinds of account and each has its own door: individuals use
 * /login and /signup, organisations use /org/login and /org/signup, and
 * institutes will get theirs with the institution sign-up (M2-5-02). The row
 * shows a badge for every kind EXCEPT the one the page already is, so a person
 * who landed on the wrong door is one click from the right one.
 *
 * An institute badge has nowhere to go yet, so it is shown but not clickable,
 * with a "Soon" tag - a link to a page that does not exist would only produce
 * a 404. Give it a route in `ROUTES` when the institution flow lands and it
 * becomes a normal link with no other change.
 */

export type AccountType = 'individual' | 'organisation' | 'institute';
export type AuthMode = 'signin' | 'signup';

interface AccountTypeSwitchProps {
  /** The kind of account THIS page is for; its badge is left out. */
  current: AccountType;
  mode: AuthMode;
}

const ROUTES: Record<AccountType, Record<AuthMode, string> | null> = {
  individual: { signin: '/login', signup: '/signup' },
  organisation: { signin: '/org/login', signup: '/org/signup' },
  // No institute pages yet (M2-5-02).
  institute: null,
};

const LABELS: Record<AccountType, string> = {
  individual: 'Individual',
  organisation: 'Organisation',
  institute: 'Institute',
};

const ORDER: readonly AccountType[] = ['individual', 'organisation', 'institute'];

const PROMPT: Record<AuthMode, string> = {
  signin: 'Login as',
  signup: 'Sign up as',
};

const BADGE_BASE =
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold';

const BADGE_LINK = `${BADGE_BASE} border-brand-navy/15 bg-brand-mist text-brand-navy transition-colors hover:border-brand-orange hover:bg-white hover:text-brand-orange focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2`;

const BADGE_SOON = `${BADGE_BASE} cursor-not-allowed border-dashed border-slate-300 bg-slate-50 text-slate-400`;

/** Small inline icons: no extra dependency, and decorative only. */
function Icon({ type }: { type: AccountType }): ReactNode {
  const common = {
    'aria-hidden': true,
    viewBox: '0 0 20 20',
    fill: 'currentColor',
    className: 'h-3.5 w-3.5',
  } as const;

  if (type === 'individual') {
    return (
      <svg {...common}>
        <path d="M10 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 7a7 7 0 0 1 14 0v.5a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5V17Z" />
      </svg>
    );
  }
  if (type === 'organisation') {
    return (
      <svg {...common}>
        <path d="M3 3.5A1.5 1.5 0 0 1 4.5 2h6A1.5 1.5 0 0 1 12 3.5V8h3.5A1.5 1.5 0 0 1 17 9.5V17h1a.5.5 0 0 1 0 1H2a.5.5 0 0 1 0-1h1V3.5ZM6 5v1.5h1.5V5H6Zm0 3.5V10h1.5V8.5H6Zm0 3.5v1.5h1.5V12H6Zm4-7v1.5h1V5h-1Zm0 3.5V10h1V8.5h-1Z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M10.4 2.2a1 1 0 0 0-.8 0l-8 3.5a1 1 0 0 0 0 1.8L4 8.6v3.2c0 1.2 2.7 2.7 6 2.7s6-1.5 6-2.7V8.6l1.4-.6V12a.8.8 0 0 0 1.6 0V6.6a1 1 0 0 0-.6-.9l-8-3.5Z" />
    </svg>
  );
}

export default function AccountTypeSwitch({ current, mode }: AccountTypeSwitchProps) {
  const others = ORDER.filter((type) => type !== current);

  return (
    <nav
      aria-label="Choose an account type"
      className="flex flex-wrap items-center gap-2"
    >
      <span className="text-xs font-medium text-slate-500">{PROMPT[mode]}</span>

      {others.map((type) => {
        const routes = ROUTES[type];

        if (!routes) {
          return (
            <span
              key={type}
              aria-disabled="true"
              title="Institute accounts are coming soon"
              className={BADGE_SOON}
            >
              <Icon type={type} />
              {LABELS[type]}
              <span className="rounded bg-slate-200 px-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Soon
              </span>
            </span>
          );
        }

        return (
          <Link key={type} href={routes[mode]} className={BADGE_LINK}>
            <Icon type={type} />
            {LABELS[type]}
          </Link>
        );
      })}
    </nav>
  );
}
