import Link from 'next/link';

/**
 * The Individual | Organization toggle at the top of the sign-in and sign-up
 * screens: a two-option segmented control, the current kind highlighted white,
 * the other one a link to its own door.
 *
 * There are two doors: individuals use /login and /signup, and organizations
 * AND institutes (colleges, universities, research institutes) use
 * /org/login and /org/signup. Institutes sit under the organization door on
 * purpose: the first thing the organization form asks is the type, and the
 * data behind it stays separate (an institute keeps its own fields).
 */

export type AccountType = 'individual' | 'organisation';
export type AuthMode = 'signin' | 'signup';

interface AccountTypeSwitchProps {
  /** The kind of account THIS page is for; shown as the selected option. */
  current: AccountType;
  mode: AuthMode;
}

const ROUTES: Record<AccountType, Record<AuthMode, string>> = {
  individual: { signin: '/login', signup: '/signup' },
  organisation: { signin: '/org/login', signup: '/org/signup' },
};

const LABELS: Record<AccountType, string> = {
  individual: 'Individual',
  organisation: 'Organization',
};

const ORDER: readonly AccountType[] = ['individual', 'organisation'];

const OPTION =
  'flex items-center justify-center rounded-lg px-3 py-2.5 text-center text-sm font-semibold transition-colors';

const SELECTED = `${OPTION} bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/5`;

const OTHER = `${OPTION} text-slate-500 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2`;

export default function AccountTypeSwitch({ current, mode }: AccountTypeSwitchProps) {
  return (
    <nav
      aria-label="Choose an account type"
      className="grid w-full grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
    >
      {ORDER.map((type) =>
        type === current ? (
          <span key={type} aria-current="page" className={SELECTED}>
            {LABELS[type]}
          </span>
        ) : (
          <Link key={type} href={ROUTES[type][mode]} className={OTHER}>
            {LABELS[type]}
          </Link>
        ),
      )}
    </nav>
  );
}
