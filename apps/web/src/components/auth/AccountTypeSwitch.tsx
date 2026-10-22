import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Account-type badges for the sign-in and sign-up screens.
 *
 * There are two doors: individuals use /login and /signup, and organisations
 * AND institutes (colleges, universities, research institutes) use
 * /org/login and /org/signup. Institutes sit under the organisation door on
 * purpose: the first thing the organisation form asks is the type, and the
 * data behind it stays separate (an institute keeps its own fields). The row
 * shows a badge for every kind EXCEPT the one the page already is, so a
 * person who landed on the wrong door is one click from the right one.
 */

export type AccountType = 'individual' | 'organisation';
export type AuthMode = 'signin' | 'signup';

interface AccountTypeSwitchProps {
  /** The kind of account THIS page is for; its badge is left out. */
  current: AccountType;
  mode: AuthMode;
}

const ROUTES: Record<AccountType, Record<AuthMode, string>> = {
  individual: { signin: '/login', signup: '/signup' },
  organisation: { signin: '/org/login', signup: '/org/signup' },
};

const LABELS: Record<AccountType, string> = {
  individual: 'Individual',
  organisation: 'Organisation / Institute',
};

const ORDER: readonly AccountType[] = ['individual', 'organisation'];

const PROMPT: Record<AuthMode, string> = {
  signin: 'Login as',
  signup: 'Sign up as',
};

const BADGE_LINK =
  'inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:border-brand-orange hover:text-orange-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2';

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
  return (
    <svg {...common}>
      <path d="M3 3.5A1.5 1.5 0 0 1 4.5 2h6A1.5 1.5 0 0 1 12 3.5V8h3.5A1.5 1.5 0 0 1 17 9.5V17h1a.5.5 0 0 1 0 1H2a.5.5 0 0 1 0-1h1V3.5ZM6 5v1.5h1.5V5H6Zm0 3.5V10h1.5V8.5H6Zm0 3.5v1.5h1.5V12H6Zm4-7v1.5h1V5h-1Zm0 3.5V10h1V8.5h-1Z" />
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

      {others.map((type) => (
        <Link key={type} href={ROUTES[type][mode]} className={BADGE_LINK}>
          <Icon type={type} />
          {LABELS[type]}
        </Link>
      ))}
    </nav>
  );
}
