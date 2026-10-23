'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  OrgProfileError,
  getOrgProfile,
  signOutOrg,
  type OrgProfileView,
} from '@/lib/api/orgProfile';

/**
 * The organisation home (M2-4-12, grown into a company page).
 *
 * Signed in as an organisation or institute admin, this is the organisation's
 * own page - cover, logo, name, tagline and an About view, in the style of a
 * LinkedIn company page - with a Dashboard tab that only the admin sees.
 *
 * Not signed in, it is still the post-sign-up destination: the "Domain
 * verified" message with a link to sign in. `/org/signup` sends people here
 * with `?name=` right after the email code, before they have a session.
 *
 * `useSearchParams` needs a Suspense boundary, so the part that reads the
 * query string is nested inside one.
 */

type Tab = 'home' | 'about' | 'dashboard';

const TYPE_LABELS: Record<string, string> = {
  startup: 'Startup',
  sme: 'Small and medium business',
  enterprise: 'Enterprise',
  government: 'Government',
  ngo: 'Non-profit',
  incubator: 'Incubator',
  industry_body: 'Industry body',
  company: 'Company',
  other: 'Organisation',
  college: 'College',
  university: 'University',
};

const FIELD_LABELS: Record<string, string> = {
  about: 'Write an About section',
  city: 'Add your city',
  website: 'Add your website',
  industry: 'Add your industry',
  sizeBand: 'Add your company size',
  state: 'Add your state',
};

const STATUS_STYLE: Record<string, { label: string; tone: string }> = {
  approved: { label: 'Approved', tone: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  pending_approval: { label: 'Waiting for approval', tone: 'border-amber-200 bg-amber-50 text-amber-800' },
  rejected: { label: 'Not approved', tone: 'border-rose-200 bg-rose-50 text-rose-700' },
  suspended: { label: 'Suspended', tone: 'border-rose-200 bg-rose-50 text-rose-700' },
};

const card = 'rounded-2xl border border-slate-200 bg-white shadow-sm';
const primaryButton =
  'inline-flex items-center justify-center rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2';
const outlineButton =
  'inline-flex items-center justify-center rounded-full border border-indigo-600 px-4 py-2 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2';

/** Two letters for the logo tile, from the first two words of the name. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || 'O';
}

function VerifiedBadge({ domain }: { domain?: string | null }) {
  return (
    <span
      role="status"
      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
        <path
          fillRule="evenodd"
          d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.3 3.3 6.8-6.8a1 1 0 0 1 1.4 0Z"
          clipRule="evenodd"
        />
      </svg>
      Domain verified{domain ? `: ${domain}` : ''}
    </span>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <div className="grid grid-cols-3 gap-3 border-t border-slate-100 py-3 text-sm first:border-t-0">
      <dt className="font-medium text-slate-500">{label}</dt>
      <dd className="col-span-2 break-words text-slate-900">{children}</dd>
    </div>
  );
}

const link = (href: string | null) =>
  href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-indigo-700 hover:underline">
      {href.replace(/^https?:\/\//, '')}
    </a>
  ) : null;

function Details({ view }: { view: OrgProfileView }) {
  const p = view.profile;
  const isOrg = view.kind === 'organization';
  return (
    <dl>
      <Detail label="Type">{TYPE_LABELS[view.type] ?? view.type}</Detail>
      <Detail label="Website">{link(p.website)}</Detail>
      {isOrg ? <Detail label="Industry">{p.industry}</Detail> : null}
      {isOrg ? <Detail label="Company size">{p.sizeBand ? `${p.sizeBand} people` : null}</Detail> : null}
      {isOrg ? <Detail label="Founded">{p.foundedYear}</Detail> : <Detail label="Established">{p.establishedYear}</Detail>}
      <Detail label="Location">{[p.city, p.state].filter(Boolean).join(', ')}</Detail>
      {isOrg ? <Detail label="Address">{p.address}</Detail> : <Detail label="Accreditation">{p.accreditation}</Detail>}
      <Detail label="LinkedIn">{link(p.linkedinUrl)}</Detail>
      <Detail label="Contact">
        {p.contactEmail ? (
          <a href={`mailto:${p.contactEmail}`} className="font-medium text-indigo-700 hover:underline">
            {p.contactEmail}
          </a>
        ) : null}
      </Detail>
    </dl>
  );
}

function CompletenessNudge({ view }: { view: OrgProfileView }) {
  if (view.completeness.percent >= 100) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-5 py-4">
      <p className="text-sm text-indigo-900">
        <span className="font-semibold">Your page is {view.completeness.percent}% complete.</span>{' '}
        A full page is easier to find and trust.
      </p>
      <Link href="/org/profile-setup" className={primaryButton}>
        Complete your page
      </Link>
    </div>
  );
}

function Dashboard({ view }: { view: OrgProfileView }) {
  const status = STATUS_STYLE[view.status] ?? { label: view.status, tone: 'border-slate-200 bg-slate-50 text-slate-700' };
  const { percent, missing } = view.completeness;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className={`${card} p-5`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</p>
          <p className={`mt-2 inline-flex rounded-full border px-3 py-1 text-sm font-semibold ${status.tone}`}>{status.label}</p>
          {view.statusReason ? <p className="mt-2 text-xs text-slate-600">Reason: {view.statusReason}</p> : null}
        </div>
        <div className={`${card} p-5`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Page completeness</p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{percent}%</p>
        </div>
        <div className={`${card} p-5`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Domain</p>
          <p className="mt-2 break-words text-sm font-semibold text-slate-900">{view.domain ?? 'Not set'}</p>
          <p className="mt-1 text-xs text-slate-600">{view.verified ? 'Verified by email code' : 'Not verified'}</p>
        </div>
      </div>

      <div className={`${card} p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">Finish your page</h2>
          <Link href="/org/profile-setup" className={outlineButton}>
            Edit page
          </Link>
        </div>
        <div
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Page completeness"
          className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"
        >
          <div className="h-full rounded-full bg-indigo-600" style={{ width: `${percent}%` }} />
        </div>
        {missing.length > 0 ? (
          <ul className="mt-4 space-y-2 text-sm text-slate-700">
            {missing.map((field) => (
              <li key={field} className="flex items-center gap-2">
                <span aria-hidden="true" className="h-4 w-4 rounded-full border-2 border-slate-300" />
                {FIELD_LABELS[field] ?? field}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm font-medium text-emerald-700">Everything is filled in. Nice work.</p>
        )}
      </div>
    </div>
  );
}

function CompanyPage({ view, onSignOut }: { view: OrgProfileView; onSignOut: () => void }) {
  const [tab, setTab] = useState<Tab>('home');
  const p = view.profile;
  const meta = [TYPE_LABELS[view.type], view.kind === 'organization' ? p.industry : p.accreditation, [p.city, p.state].filter(Boolean).join(', ')]
    .filter(Boolean)
    .join(' · ');
  const tabs: { id: Tab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'about', label: 'About' },
    { id: 'dashboard', label: 'Dashboard' },
  ];

  return (
    <main className="min-h-screen w-full bg-slate-100">
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <header className={`${card} overflow-hidden`}>
          <div className="h-32 bg-gradient-to-r from-indigo-700 via-indigo-600 to-sky-500 sm:h-40" aria-hidden="true" />
          <div className="px-5 pb-0 sm:px-8">
            <div className="-mt-12 flex items-end justify-between gap-3">
              <span
                role="img"
                aria-label={`${view.name} logo`}
                className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border-4 border-white bg-slate-900 text-3xl font-black text-white shadow-md"
              >
                {initials(view.name)}
              </span>
              <div className="flex flex-wrap justify-end gap-2 pb-2">
                <Link href="/org/profile-setup" className={outlineButton}>
                  Edit page
                </Link>
                <button type="button" onClick={onSignOut} className="rounded-full px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800">
                  Sign out
                </button>
              </div>
            </div>

            <div className="mt-3 space-y-1">
              <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">{view.name}</h1>
              {p.tagline ? <p className="text-sm text-slate-700">{p.tagline}</p> : null}
              {meta ? <p className="text-sm text-slate-500">{meta}</p> : null}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {view.verified ? <VerifiedBadge domain={view.domain} /> : null}
                {p.website ? (
                  <a href={p.website} target="_blank" rel="noopener noreferrer" className={primaryButton}>
                    Visit website
                  </a>
                ) : null}
              </div>
            </div>

            <nav role="tablist" aria-label="Page sections" className="mt-4 flex gap-6 border-t border-slate-200">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  id={`tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  aria-controls={`panel-${t.id}`}
                  onClick={() => setTab(t.id)}
                  className={`-mb-px border-b-2 py-3 text-sm font-semibold transition ${
                    tab === t.id
                      ? 'border-indigo-600 text-indigo-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          </div>
        </header>

        <section role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="space-y-4">
          {tab === 'home' ? (
            <>
              <CompletenessNudge view={view} />
              <div className={`${card} p-5 sm:p-8`}>
                <h2 className="text-base font-bold text-slate-900">Overview</h2>
                {p.about ? (
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">{p.about}</p>
                ) : (
                  <p className="mt-2 text-sm text-slate-500">
                    No overview yet.{' '}
                    <Link href="/org/profile-setup" className="font-semibold text-indigo-700 hover:underline">
                      Add one
                    </Link>
                    .
                  </p>
                )}
              </div>
            </>
          ) : null}

          {tab === 'about' ? (
            <div className={`${card} p-5 sm:p-8`}>
              <h2 className="text-base font-bold text-slate-900">About {view.name}</h2>
              {p.about ? (
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">{p.about}</p>
              ) : null}
              <h3 className="mb-1 mt-6 text-sm font-bold text-slate-900">Details</h3>
              <Details view={view} />
            </div>
          ) : null}

          {tab === 'dashboard' ? <Dashboard view={view} /> : null}
        </section>
      </div>
    </main>
  );
}

/** Shown to someone with no session: the sign-up success message. */
function GuestView() {
  const params = useSearchParams();
  const name = params.get('name')?.trim() ?? '';
  const resendFailed = params.get('resend') === '1';

  return (
    <main className="min-h-screen w-full bg-slate-50">
      <div className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-4 py-10">
        <section className="w-full space-y-6 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-[0_1px_2px_0_rgba(15,23,42,0.04),0_16px_40px_-16px_rgba(15,23,42,0.18)] sm:p-8">
          <span className="mx-auto flex items-center justify-center rounded-lg bg-slate-900 p-2 text-sm font-black">
            <span className="text-[#FF9933]">I</span>
            <span className="text-white">I</span>
            <span className="text-[#128807]">H</span>
          </span>

          <div className="flex justify-center">
            <VerifiedBadge />
          </div>

          <div className="space-y-2">
            <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">
              {name ? `Welcome, ${name}` : 'Your organisation is ready'}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              Your email domain has been verified. Your team can now publish
              projects under this organisation and appear on its roll.
            </p>
          </div>

          {resendFailed ? (
            <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-900">
              We could not send your verification email. You can request
              another one once you sign in.
            </p>
          ) : null}

          <div className="space-y-3 pt-2">
            <Link
              href="/org/login"
              className="flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-500/30 transition-all hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 active:scale-[0.99]"
            >
              Continue to organisation sign in
            </Link>
            <Link href="/" className="block text-center text-xs text-slate-500">
              <span className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline">Back to home</span>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}

function LandingContent() {
  const router = useRouter();
  const [view, setView] = useState<OrgProfileView | null>(null);
  const [state, setState] = useState<'loading' | 'guest' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    getOrgProfile()
      .then((data) => {
        if (cancelled) return;
        setView(data);
        setState('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // Not signed in, or not an organisation account: the sign-up message.
        const status = error instanceof OrgProfileError ? error.status : undefined;
        setState(status === 401 || status === 403 ? 'guest' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function signOut() {
    await signOutOrg();
    router.push('/org/login');
  }

  if (state === 'loading') return null;
  if (state === 'ready' && view) return <CompanyPage view={view} onSignOut={signOut} />;
  return <GuestView />;
}

export default function OrgLandingPage() {
  return (
    <Suspense fallback={null}>
      <LandingContent />
    </Suspense>
  );
}
