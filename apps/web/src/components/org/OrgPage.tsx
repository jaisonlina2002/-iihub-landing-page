'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import type { OrgKind, OrgProfileFields } from '@/lib/api/orgProfile';

/**
 * An organisation or institution page, in the style of a company page: cover,
 * logo tile, name, tagline and Home / About tabs.
 *
 * One component serves two audiences:
 *  - every signed-in user sees the public tabs (Home, About);
 *  - the page's own admin also gets `manage`, which adds the Dashboard tab,
 *    the Edit page and Sign out buttons and the completeness nudge.
 */

export interface OrgPageData {
  kind: OrgKind;
  name: string;
  type: string;
  domain: string | null;
  verified: boolean;
  slug: string | null;
  profile: OrgProfileFields;
}

export interface OrgPageManage {
  status: string;
  statusReason: string | null;
  completeness: { percent: number; missing: string[] };
  onSignOut: () => void;
}

type Tab = 'home' | 'about' | 'dashboard';

export const TYPE_LABELS: Record<string, string> = {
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
  research_institute: 'Research institute',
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
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || 'O';
}

export function VerifiedBadge({ domain }: { domain?: string | null }) {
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

function Details({ page }: { page: OrgPageData }) {
  const p = page.profile;
  const isOrg = page.kind === 'organization';
  return (
    <dl>
      <Detail label="Type">{TYPE_LABELS[page.type] ?? page.type}</Detail>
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

function CompletenessNudge({ percent }: { percent: number }) {
  if (percent >= 100) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-5 py-4">
      <p className="text-sm text-indigo-900">
        <span className="font-semibold">Your page is {percent}% complete.</span>{' '}
        A full page is easier to find and trust.
      </p>
      <Link href="/org/profile-setup" className={primaryButton}>
        Complete your page
      </Link>
    </div>
  );
}

function Dashboard({ page, manage }: { page: OrgPageData; manage: OrgPageManage }) {
  const status = STATUS_STYLE[manage.status] ?? { label: manage.status, tone: 'border-slate-200 bg-slate-50 text-slate-700' };
  const { percent, missing } = manage.completeness;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className={`${card} p-5`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</p>
          <p className={`mt-2 inline-flex rounded-full border px-3 py-1 text-sm font-semibold ${status.tone}`}>{status.label}</p>
          {manage.statusReason ? <p className="mt-2 text-xs text-slate-600">Reason: {manage.statusReason}</p> : null}
        </div>
        <div className={`${card} p-5`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Page completeness</p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{percent}%</p>
        </div>
        <div className={`${card} p-5`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Domain</p>
          <p className="mt-2 break-words text-sm font-semibold text-slate-900">{page.domain ?? 'Not set'}</p>
          <p className="mt-1 text-xs text-slate-600">{page.verified ? 'Verified by email code' : 'Not verified'}</p>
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

        {page.slug ? (
          <p className="mt-5 border-t border-slate-100 pt-4 text-sm text-slate-600">
            Everyone on the platform can open your page at{' '}
            <Link href={pagePath(page)} className="font-semibold text-indigo-700 hover:underline">
              {pagePath(page)}
            </Link>
            .
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The public link of a page: /company/<slug> or /institution/<slug>. */
export function pagePath(page: Pick<OrgPageData, 'kind' | 'slug'>): string {
  return `/${page.kind === 'organization' ? 'company' : 'institution'}/${page.slug ?? ''}`;
}

export default function OrgPage({
  page,
  manage,
  banner,
}: {
  page: OrgPageData;
  manage?: OrgPageManage;
  /** Shown above the header, for example "This is your page". */
  banner?: ReactNode;
}) {
  const [tab, setTab] = useState<Tab>('home');
  const p = page.profile;
  const meta = [
    TYPE_LABELS[page.type],
    page.kind === 'organization' ? p.industry : p.accreditation,
    [p.city, p.state].filter(Boolean).join(', '),
  ]
    .filter(Boolean)
    .join(' · ');
  const tabs: { id: Tab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'about', label: 'About' },
    ...(manage ? [{ id: 'dashboard' as const, label: 'Dashboard' }] : []),
  ];

  return (
    <main className="min-h-screen w-full bg-slate-100">
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        {banner}
        <header className={`${card} overflow-hidden`}>
          <div className="h-32 bg-gradient-to-r from-indigo-700 via-indigo-600 to-sky-500 sm:h-40" aria-hidden="true" />
          <div className="px-5 pb-0 sm:px-8">
            <div className="-mt-12 flex items-end justify-between gap-3">
              <span
                role="img"
                aria-label={`${page.name} logo`}
                className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border-4 border-white bg-slate-900 text-3xl font-black text-white shadow-md"
              >
                {initials(page.name)}
              </span>
              {manage ? (
                <div className="flex flex-wrap justify-end gap-2 pb-2">
                  <Link href="/org/profile-setup" className={outlineButton}>
                    Edit page
                  </Link>
                  <button
                    type="button"
                    onClick={manage.onSignOut}
                    className="rounded-full px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    Sign out
                  </button>
                </div>
              ) : null}
            </div>

            <div className="mt-3 space-y-1">
              <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">{page.name}</h1>
              {p.tagline ? <p className="text-sm text-slate-700">{p.tagline}</p> : null}
              {meta ? <p className="text-sm text-slate-500">{meta}</p> : null}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {page.verified ? <VerifiedBadge domain={page.domain} /> : null}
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
              {manage ? <CompletenessNudge percent={manage.completeness.percent} /> : null}
              <div className={`${card} p-5 sm:p-8`}>
                <h2 className="text-base font-bold text-slate-900">Overview</h2>
                {p.about ? (
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">{p.about}</p>
                ) : manage ? (
                  <p className="mt-2 text-sm text-slate-500">
                    No overview yet.{' '}
                    <Link href="/org/profile-setup" className="font-semibold text-indigo-700 hover:underline">
                      Add one
                    </Link>
                    .
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-slate-500">This page has no overview yet.</p>
                )}
              </div>
            </>
          ) : null}

          {tab === 'about' ? (
            <div className={`${card} p-5 sm:p-8`}>
              <h2 className="text-base font-bold text-slate-900">About {page.name}</h2>
              {p.about ? (
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">{p.about}</p>
              ) : null}
              <h3 className="mb-1 mt-6 text-sm font-bold text-slate-900">Details</h3>
              <Details page={page} />
            </div>
          ) : null}

          {tab === 'dashboard' && manage ? <Dashboard page={page} manage={manage} /> : null}
        </section>
      </div>
    </main>
  );
}
