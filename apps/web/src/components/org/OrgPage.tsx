'use client';

import PeopleTab from './PeopleTab';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';

import type { OrgKind, OrgProfileFields, PublicCourse } from '@/lib/api/orgProfile';

/**
 * An organisation or institution page.
 *
 * One component, two audiences:
 *  - every signed-in user sees the public side: header, Home and About tabs,
 *    and an "at a glance" sidebar;
 *  - the page's own admin also gets `manage`, which adds the account bar
 *    (view as visitor, my account, sign out), the Edit page button, the
 *    Dashboard tab and the page-strength card.
 */

export interface OrgPageData {
  kind: OrgKind;
  name: string;
  type: string;
  domain: string | null;
  verified: boolean;
  /** Stable URL while a clean logo is stored; null (or absent) shows initials. */
  logoUrl?: string | null;
  slug: string | null;
  coverUrl?: string | null;
  profile: OrgProfileFields;
  /** Institution pages only: the programmes listed on the About tab. */
  courses?: PublicCourse[];
}

export interface OrgPageManage {
  status: string;
  statusReason: string | null;
  completeness: { percent: number; missing: string[] };
  onSignOut: () => void;
}

type Tab = 'home' | 'about' | 'people' | 'dashboard';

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

const STATUS_STYLE: Record<string, { label: string; tone: string; dot: string }> = {
  approved: { label: 'Approved', tone: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500' },
  pending_approval: { label: 'Waiting for approval', tone: 'bg-amber-50 text-amber-800 ring-amber-200', dot: 'bg-amber-500' },
  rejected: { label: 'Not approved', tone: 'bg-rose-50 text-rose-700 ring-rose-200', dot: 'bg-rose-500' },
  suspended: { label: 'Suspended', tone: 'bg-rose-50 text-rose-700 ring-rose-200', dot: 'bg-rose-500' },
};

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const primaryButton = `inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 transition-colors duration-200 hover:bg-indigo-700 ${focus}`;
const outlineButton = `inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition-colors duration-200 hover:border-slate-400 hover:bg-slate-50 ${focus}`;

/** Two letters for the logo tile, from the first two words of the name. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || 'O';
}

/** The public link of a page: /company/<slug> or /institution/<slug>. */
export function pagePath(page: Pick<OrgPageData, 'kind' | 'slug'>): string {
  return `/${page.kind === 'organization' ? 'company' : 'institution'}/${page.slug ?? ''}`;
}

/* ------------------------------------------------------------------ */
/* Small icons (24x24 outline)                                         */
/* ------------------------------------------------------------------ */

const ICON_PATHS = {
  building: 'M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 9h5a1 1 0 0 1 1 1v11M2 21h20M8 8h2M8 12h2M8 16h2',
  tag: 'M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9zM8 8h.01',
  pin: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  users: 'M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20M10 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 5.2a3.5 3.5 0 0 1 0 6.6',
  calendar: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9S14.5 18.4 12 21c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z',
  mail: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM3 7l9 6 9-6',
  check: 'M5 12.5l4.2 4.2L19 7',
  copy: 'M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
} as const;

function Icon({ name, className = 'h-4 w-4' }: { name: keyof typeof ICON_PATHS; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

export function VerifiedBadge({ domain }: { domain?: string | null }) {
  return (
    <span
      role="status"
      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200"
    >
      <Icon name="check" className="h-3.5 w-3.5" />
      Domain verified{domain ? `: ${domain}` : ''}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */

const websiteLabel = (href: string) => href.replace(/^https?:\/\//, '').replace(/\/$/, '');

/** The facts shown under the name and in the sidebar, in one place. */
function facts(page: OrgPageData) {
  const p = page.profile;
  const isOrg = page.kind === 'organization';
  const location = [p.city, p.state].filter(Boolean).join(', ');
  return {
    type: TYPE_LABELS[page.type] ?? page.type,
    focus: isOrg ? p.industry : p.accreditation,
    location,
    size: isOrg && p.sizeBand ? `${p.sizeBand} people` : null,
    year: isOrg ? p.foundedYear : p.establishedYear,
    yearLabel: isOrg ? 'Founded' : 'Established',
  };
}

function TopBar({ page, manage }: { page: OrgPageData; manage?: OrgPageManage }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className={`shrink-0 rounded ${focus}`} aria-label="I2HUB home">
            <Image src="/iihub-wordmark-dark.png" alt="I2HUB" width={1418} height={392} className="h-9 w-auto" />
          </Link>
          {manage ? (
            <>
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                Admin
              </span>
              <span className="hidden border-l border-slate-200 pl-3 text-sm font-semibold text-slate-500 md:inline">
                Organisation Console
              </span>
            </>
          ) : null}
        </div>

        {manage ? (
          <nav aria-label="Account" className="flex items-center gap-1 text-sm font-semibold">
            {page.slug ? (
              <Link
                href={pagePath(page)}
                className={`hidden min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-slate-600 hover:bg-slate-100 hover:text-slate-900 sm:inline-flex ${focus}`}
              >
                View as visitor
                <Icon name="external" className="h-3.5 w-3.5" />
              </Link>
            ) : null}
            <Link
              href="/account"
              className={`inline-flex min-h-[40px] items-center rounded-lg px-3 text-slate-600 hover:bg-slate-100 hover:text-slate-900 ${focus}`}
            >
              My account
            </Link>
            <button
              type="button"
              onClick={manage.onSignOut}
              className={`inline-flex min-h-[40px] cursor-pointer items-center rounded-lg px-3 text-slate-600 hover:bg-slate-100 hover:text-slate-900 ${focus}`}
            >
              Sign out
            </button>
          </nav>
        ) : (
          <Link
            href="/"
            className={`inline-flex min-h-[40px] items-center rounded-lg px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 ${focus}`}
          >
            Home
          </Link>
        )}
      </div>
    </header>
  );
}

function Meta({ icon, children }: { icon: keyof typeof ICON_PATHS; children: ReactNode }) {
  if (!children) return null;
  return (
    <li className="inline-flex items-center gap-1.5 text-sm text-slate-600">
      <Icon name={icon} className="h-4 w-4 text-slate-400" />
      {children}
    </li>
  );
}

/** One row of the "at a glance" list. */
function Glance({ icon, label, children }: { icon: keyof typeof ICON_PATHS; label: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        <Icon name={icon} />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-0.5 break-words text-sm font-medium text-slate-900">{children}</p>
      </div>
    </li>
  );
}

const externalLink = (href: string | null | undefined) =>
  href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-indigo-700 hover:underline">
      {websiteLabel(href)}
    </a>
  ) : null;

function AtAGlance({ page }: { page: OrgPageData }) {
  const f = facts(page);
  const p = page.profile;
  return (
    <section className={`${card} p-5`} aria-labelledby="glance-heading">
      <h2 id="glance-heading" className="font-heading text-base font-bold text-slate-900">
        At a glance
      </h2>
      <ul className="mt-4 divide-y divide-slate-100">
        <Glance icon="building" label="Type">{f.type}</Glance>
        <Glance icon="globe" label="Website">{externalLink(p.website)}</Glance>
        <Glance icon="tag" label={page.kind === 'organization' ? 'Industry' : 'Accreditation'}>{f.focus}</Glance>
        <Glance icon="users" label="Company size">{f.size}</Glance>
        <Glance icon="calendar" label={f.yearLabel}>{f.year}</Glance>
        <Glance icon="pin" label="Location">{f.location}</Glance>
        <Glance icon="mail" label="Contact">
          {p.contactEmail ? (
            <a href={`mailto:${p.contactEmail}`} className="text-indigo-700 hover:underline">
              {p.contactEmail}
            </a>
          ) : null}
        </Glance>
      </ul>
    </section>
  );
}

/** A ring that fills to `percent` when it first appears. */
function StrengthRing({ percent }: { percent: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(percent));
    return () => cancelAnimationFrame(id);
  }, [percent]);

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  return (
    <div
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Page completeness"
      className="relative h-20 w-20 shrink-0"
    >
      <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="40" cy="40" r={radius} fill="none" stroke="#E2E8F0" strokeWidth="7" />
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke="#4F46E5"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - shown / 100)}
          style={{ transition: 'stroke-dashoffset 900ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      <span className="font-heading absolute inset-0 flex items-center justify-center text-lg font-extrabold text-slate-900">
        {percent}%
      </span>
    </div>
  );
}

function strengthLine(percent: number): string {
  if (percent >= 100) return 'Everything is filled in. Nice work.';
  if (percent >= 60) return 'Almost there. A full page is easier to find and trust.';
  return 'Add a few details so people can find and trust your page.';
}

function StrengthCard({ manage }: { manage: OrgPageManage }) {
  const { percent, missing } = manage.completeness;
  return (
    <section className={`${card} p-5`} aria-labelledby="strength-heading">
      <h2 id="strength-heading" className="font-heading text-base font-bold text-slate-900">
        Page strength
      </h2>
      <div className="mt-4 flex items-center gap-4">
        <StrengthRing percent={percent} />
        <p className="text-sm leading-6 text-slate-600">
          {percent < 100 ? (
            <>
              <span className="font-semibold text-slate-900">Your page is {percent}% complete.</span>{' '}
              {strengthLine(percent)}
            </>
          ) : (
            strengthLine(percent)
          )}
        </p>
      </div>
      {missing.length > 0 ? (
        <Link href="/org/profile-setup" className={`${primaryButton} mt-5 w-full`}>
          Complete your page
        </Link>
      ) : null}
    </section>
  );
}

function CopyLink({ page }: { page: OrgPageData }) {
  const [copied, setCopied] = useState(false);
  const path = pagePath(page);
  const url = typeof window === 'undefined' ? path : `${window.location.origin}${path}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is shown, so it can still be selected by hand.
    }
  }

  return (
    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5 pl-3.5">
      <span className="min-w-0 flex-1 truncate text-sm text-slate-700" title={url}>
        {url.replace(/^https?:\/\//, '')}
      </span>
      <button
        type="button"
        onClick={copy}
        className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3.5 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-slate-200 transition-colors hover:bg-slate-100 ${focus}`}
      >
        <Icon name={copied ? 'check' : 'copy'} className="h-4 w-4" />
        {copied ? 'Copied' : 'Copy link'}
      </button>
    </div>
  );
}

const statusStyle = (status: string) =>
  STATUS_STYLE[status] ?? {
    label: status,
    tone: 'bg-slate-50 text-slate-700 ring-slate-200',
    dot: 'bg-slate-400',
  };

/** The review status, shown to the page's own admin next to the verified badge. */
function StatusChip({ status }: { status: string }) {
  const s = statusStyle(status);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${s.tone}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
      {s.label}
    </span>
  );
}

const comingSoon =
  'rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-500';

/**
 * "Start a post" box at the top of the owner's Home tab, as on a company page
 * elsewhere. It opens the shared composer: the server resolves the posting
 * account from the session, so the page's own admin posts as this page.
 */
function PostComposer({ page }: { page: OrgPageData }) {
  return (
    <div className={`${card} p-4 sm:p-5`} aria-labelledby="composer-heading">
      <div className="flex items-center justify-between gap-3">
        <h2 id="composer-heading" className="sr-only">
          Start a post
        </h2>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span
            aria-hidden="true"
            className="font-heading flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-indigo-900 text-sm font-black text-white"
          >
            {initials(page.name)}
          </span>
          <Link
            href="/create"
            className="min-h-[44px] min-w-0 flex-1 truncate rounded-xl border border-slate-200 bg-slate-50 px-4 text-left text-sm font-semibold text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/40"
          >
            Start a post as {page.name}
          </Link>
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Openings, challenges and updates you post will show on this page.
      </p>
    </div>
  );
}

/** What the page will list once posting opens. Empty today, and says why. */
function OpenPositions({ manage }: { manage: boolean }) {
  return (
    <div className={`${card} p-5 sm:p-7`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-lg font-bold text-slate-900">Open positions and challenges</h2>
        <span className={comingSoon}>Coming soon</span>
      </div>
      <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center">
        <p className="text-sm font-bold text-slate-900">No openings yet</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
          {manage
            ? 'Internships, jobs and challenges you post will appear here.'
            : 'This organisation has not posted any openings or challenges yet.'}
        </p>
        {manage ? (
          <button
            type="button"
            disabled
            className="mt-4 min-h-[40px] cursor-not-allowed rounded-xl bg-slate-200 px-5 text-sm font-semibold text-slate-500"
          >
            Post an opening (Coming soon)
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** The owner's shortcuts, at the top of the sidebar. */
function AdminTools({ onDashboard }: { onDashboard: () => void }) {
  const row = `flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 ${focus}`;
  return (
    <section className={`${card} p-3`} aria-labelledby="admin-tools-heading">
      <h2 id="admin-tools-heading" className="px-3 pb-1 pt-2 text-xs font-bold uppercase tracking-wide text-slate-500">
        Admin tools
      </h2>
      <ul>
        <li>
          <Link href="/org/profile-setup" className={row}>
            Edit page details
            <Icon name="external" className="h-4 w-4 text-slate-400" />
          </Link>
        </li>
        <li>
          <button type="button" onClick={onDashboard} className={row}>
            Open the dashboard
          </button>
        </li>
        <li>
          <span className={`${row} cursor-not-allowed text-slate-400`} aria-disabled="true">
            Invite your team
            <span className={comingSoon}>Soon</span>
          </span>
        </li>
      </ul>
    </section>
  );
}

function Dashboard({ page, manage }: { page: OrgPageData; manage: OrgPageManage }) {
  const status = statusStyle(manage.status);
  const { percent, missing } = manage.completeness;
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className={`${card} p-5`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</p>
          <p className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset ${status.tone}`}>
            <span className={`h-2 w-2 rounded-full ${status.dot}`} aria-hidden="true" />
            {status.label}
          </p>
          {manage.statusReason ? <p className="mt-3 text-xs leading-5 text-slate-600">Reason: {manage.statusReason}</p> : null}
        </div>
        <div className={`${card} p-5`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Page completeness</p>
          <p className="font-heading mt-2 text-4xl font-extrabold text-slate-900">{percent}%</p>
        </div>
        <div className={`${card} p-5`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Domain</p>
          <p className="mt-2 break-words text-sm font-semibold text-slate-900">{page.domain ?? 'Not set'}</p>
          <p className="mt-1 text-xs text-slate-600">{page.verified ? 'Verified by email code' : 'Not verified'}</p>
        </div>
      </div>

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="finish-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="finish-heading" className="font-heading text-lg font-bold text-slate-900">
            Finish your page
          </h2>
          <Link href="/org/profile-setup" className={`${outlineButton} min-h-[40px]`}>
            Edit page
          </Link>
        </div>
        {missing.length > 0 ? (
          <ul className="mt-4 divide-y divide-slate-100">
            {missing.map((field) => (
              <li key={field}>
                <Link
                  href="/org/profile-setup"
                  className={`group flex min-h-[48px] items-center justify-between gap-3 rounded-lg text-sm text-slate-700 hover:text-slate-900 ${focus}`}
                >
                  <span className="flex items-center gap-3">
                    <span aria-hidden="true" className="h-4 w-4 rounded-full border-2 border-slate-300 group-hover:border-indigo-500" />
                    {FIELD_LABELS[field] ?? field}
                  </span>
                  <span aria-hidden="true" className="text-slate-400 transition-transform group-hover:translate-x-0.5">&rarr;</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm font-medium text-emerald-700">Everything is filled in. Nice work.</p>
        )}
      </section>

      {page.slug ? (
        <section className={`${card} p-5 sm:p-6`} aria-labelledby="share-heading">
          <h2 id="share-heading" className="font-heading text-lg font-bold text-slate-900">
            Share your page
          </h2>
          <p className="mt-1 text-sm text-slate-600">Everyone signed in to IIHub can open this link.</p>
          <div className="mt-4">
            <CopyLink page={page} />
          </div>
        </section>
      ) : null}
    </div>
  );
}

function AboutDetails({ page }: { page: OrgPageData }) {
  const f = facts(page);
  const p = page.profile;
  const rows: { label: string; value: ReactNode }[] = [
    { label: 'Type', value: f.type },
    { label: 'Website', value: externalLink(p.website) },
    { label: page.kind === 'organization' ? 'Industry' : 'Accreditation', value: f.focus },
    { label: 'Company size', value: f.size },
    { label: f.yearLabel, value: f.year },
    { label: 'Location', value: f.location },
    { label: 'Address', value: page.kind === 'organization' ? p.address : null },
    { label: 'PIN code', value: p.pincode },
    { label: 'Funding stage', value: page.kind === 'organization' ? p.fundingStage : null },
    { label: 'Business model', value: page.kind === 'organization' ? p.businessModel : null },
    { label: 'Affiliated to', value: page.kind === 'institution' ? p.affiliation : null },
    { label: page.kind === 'organization' ? 'Careers' : 'Admissions', value: externalLink(p.applyUrl) },
    { label: 'LinkedIn', value: externalLink(p.linkedinUrl) },
    { label: 'X (Twitter)', value: externalLink(p.twitterUrl) },
    { label: 'Instagram', value: externalLink(p.instagramUrl) },
    { label: 'YouTube', value: externalLink(p.youtubeUrl) },
    { label: 'Phone', value: p.contactPhone ? <a href={`tel:+91${p.contactPhone}`} className="text-indigo-700 hover:underline">{p.contactPhone}</a> : null },
    {
      label: 'Contact',
      value: p.contactEmail ? (
        <a href={`mailto:${p.contactEmail}`} className="text-indigo-700 hover:underline">
          {p.contactEmail}
        </a>
      ) : null,
    },
  ].filter((row) => Boolean(row.value));

  return (
    <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
      {rows.map((row) => (
        <div key={row.label}>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{row.label}</dt>
          <dd className="mt-0.5 break-words text-sm font-medium text-slate-900">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const COURSE_TYPE_LABEL: Record<string, string> = {
  degree: 'Degree',
  diploma: 'Diploma',
  certificate: 'Certificate',
  doctoral: 'Doctoral',
  fellowship: 'Fellowship',
};

/**
 * The programmes an institution offers, on the About tab. Grouped under each
 * department in server order (department name ascending, institution-wide
 * programmes last), with the type and duration a visitor scanning for a
 * programme wants first. Departments are not listed separately.
 */
function Programmes({ courses }: { courses: PublicCourse[] }) {
  const groups: { name: string; items: PublicCourse[] }[] = [];
  for (const course of courses) {
    const name = course.department ?? 'Institution-wide';
    const last = groups[groups.length - 1];
    if (last && last.name === name) {
      last.items.push(course);
    } else {
      groups.push({ name, items: [course] });
    }
  }
  return (
    <div className="mt-7 border-t border-slate-100 pt-5">
      <h3 className="text-sm font-bold text-slate-900">Programmes &amp; courses</h3>
      <div className="mt-3 space-y-4">
        {groups.map((group) => (
          <div key={group.name}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{group.name}</p>
            <ul className="mt-1.5 divide-y divide-slate-100">
              {group.items.map((course) => (
                <li key={`${course.name}|${course.type}|${course.duration}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
                  <span className="break-words text-sm font-medium text-slate-900">{course.name}</span>
                  <span className="shrink-0 text-xs text-slate-500">
                    {COURSE_TYPE_LABEL[course.type] ?? course.type} · {course.duration}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The page                                                            */
/* ------------------------------------------------------------------ */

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
  const f = facts(page);
  const tabs: { id: Tab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'about', label: 'About' },
    // Everyone who linked their profile here (LinkedIn-style). Needs a page address.
    ...(page.slug ? [{ id: 'people' as const, label: 'People' }] : []),
    ...(manage ? [{ id: 'dashboard' as const, label: 'Dashboard' }] : []),
  ];

  return (
    <div className="min-h-screen w-full bg-slate-100">
      <TopBar page={page} manage={manage} />

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:px-6">
        {banner ? (
          <div className="anim-rise mb-4">{banner}</div>
        ) : manage ? (
          <p className="anim-rise mb-4 rounded-xl bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-900">
            This is your page. Only you see the admin tools.
          </p>
        ) : null}

        <header className={`${card} anim-rise overflow-hidden`}>
          <div className="relative h-36 overflow-hidden bg-gradient-to-br from-indigo-700 via-indigo-600 to-sky-500 sm:h-48" aria-hidden="true">
            {page.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={page.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <>
                <div
                  className="absolute inset-0 opacity-60"
                  style={{
                    backgroundImage: 'radial-gradient(rgba(255,255,255,0.28) 1px, transparent 1px)',
                    backgroundSize: '22px 22px',
                  }}
                />
                <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
                <div className="absolute -bottom-24 left-1/4 h-56 w-56 rounded-full bg-sky-300/20 blur-2xl" />
              </>
            )}
          </div>

          <div className="px-5 sm:px-8">
            <div className="-mt-12 flex items-end justify-between gap-4 sm:-mt-14">
              {page.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={page.logoUrl}
                  alt={`${page.name} logo`}
                  className="relative z-10 h-24 w-24 shrink-0 rounded-2xl bg-white object-cover shadow-xl ring-4 ring-white sm:h-28 sm:w-28"
                />
              ) : (
                <span
                  role="img"
                  aria-label={`${page.name} logo`}
                  className="font-heading relative z-10 flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-800 to-indigo-900 text-3xl font-black text-white shadow-xl ring-4 ring-white sm:h-28 sm:w-28 sm:text-4xl"
                >
                  {initials(page.name)}
                </span>
              )}
              <div className="relative z-10 flex flex-wrap justify-end gap-2 pb-1">
                {manage ? (
                  <Link href="/org/profile-setup" className={primaryButton}>
                    Edit page
                  </Link>
                ) : p.website ? (
                  <a href={p.website} target="_blank" rel="noopener noreferrer" className={primaryButton}>
                    Visit website
                  </a>
                ) : null}
              </div>
            </div>

            <div className="mt-4">
              <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{page.name}</h1>
              {p.tagline ? <p className="mt-1 text-base text-slate-700">{p.tagline}</p> : null}

              <ul className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5" aria-label="Page facts">
                <Meta icon="building">{f.type}</Meta>
                <Meta icon="tag">{f.focus}</Meta>
                <Meta icon="pin">{f.location}</Meta>
                <Meta icon="users">{f.size}</Meta>
                <Meta icon="calendar">{f.year ? `${f.yearLabel} ${f.year}` : null}</Meta>
              </ul>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                {page.verified ? <VerifiedBadge domain={page.domain} /> : null}
                {manage ? <StatusChip status={manage.status} /> : null}
                {manage && p.website ? (
                  <a href={p.website} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:underline ${focus}`}>
                    Visit website
                    <Icon name="external" className="h-3.5 w-3.5" />
                  </a>
                ) : null}
              </div>
            </div>

            <nav role="tablist" aria-label="Page sections" className="mt-5 flex gap-7 overflow-x-auto border-t border-slate-200 [scrollbar-width:none]">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  id={`tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-label={t.label}
                  aria-selected={tab === t.id}
                  aria-controls={`panel-${t.id}`}
                  onClick={() => setTab(t.id)}
                  className={`-mb-px min-h-[48px] shrink-0 cursor-pointer border-b-2 text-sm font-semibold transition-colors ${focus} ${
                    tab === t.id
                      ? 'border-indigo-600 text-indigo-700'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                  {t.id === 'dashboard' ? (
                    <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700">
                      Owner
                    </span>
                  ) : null}
                </button>
              ))}
            </nav>
          </div>
        </header>

        <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <section
            role="tabpanel"
            id={`panel-${tab}`}
            aria-labelledby={`tab-${tab}`}
            className="anim-rise space-y-5"
            style={{ animationDelay: '0.08s' }}
          >
            {tab === 'home' && manage ? <PostComposer page={page} /> : null}

            {tab === 'home' ? (
              <div className={`${card} p-5 sm:p-7`}>
                <h2 className="font-heading text-lg font-bold text-slate-900">Overview</h2>
                {p.about ? (
                  <>
                    <p className="mt-3 line-clamp-4 whitespace-pre-line text-[15px] leading-7 text-slate-700">{p.about}</p>
                    <button
                      type="button"
                      onClick={() => setTab('about')}
                      className={`mt-4 inline-flex min-h-[40px] cursor-pointer items-center gap-1 text-sm font-semibold text-indigo-700 hover:underline ${focus}`}
                    >
                      Read more on About tab
                      <span aria-hidden="true">&rsaquo;</span>
                    </button>
                  </>
                ) : manage ? (
                  <p className="mt-3 text-sm text-slate-500">
                    No overview yet.{' '}
                    <Link href="/org/profile-setup" className="font-semibold text-indigo-700 hover:underline">
                      Add one
                    </Link>
                    .
                  </p>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">This page has no overview yet.</p>
                )}
              </div>
            ) : null}

            {tab === 'home' ? <OpenPositions manage={!!manage} /> : null}

            {tab === 'about' ? (
              <div className={`${card} p-5 sm:p-7`}>
                <h2 className="font-heading text-lg font-bold text-slate-900">About {page.name}</h2>
                {p.about ? (
                  <p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-slate-700">{p.about}</p>
                ) : null}
                {p.mission ? (
                  <>
                    <h3 className="mt-6 text-sm font-bold text-slate-900">Our mission</h3>
                    <p className="mt-1 whitespace-pre-line text-[15px] leading-7 text-slate-700">{p.mission}</p>
                  </>
                ) : null}
                {p.offerings ? (
                  <>
                    <h3 className="mt-6 text-sm font-bold text-slate-900">{page.kind === 'organization' ? 'Products and services' : 'Programmes and courses'}</h3>
                    <p className="mt-1 whitespace-pre-line text-[15px] leading-7 text-slate-700">{p.offerings}</p>
                  </>
                ) : null}
                <h3 className="mt-7 border-t border-slate-100 pt-5 text-sm font-bold text-slate-900">Details</h3>
                <AboutDetails page={page} />
                {page.kind === 'institution' && page.courses && page.courses.length > 0 ? (
                  <Programmes courses={page.courses} />
                ) : null}
              </div>
            ) : null}

            {tab === 'people' && page.slug ? <PeopleTab kind={page.kind} slug={page.slug} name={page.name} /> : null}

            {tab === 'dashboard' && manage ? <Dashboard page={page} manage={manage} /> : null}
          </section>

          <aside className="anim-rise space-y-5" style={{ animationDelay: '0.14s' }} aria-label="Page summary">
            {manage ? <AdminTools onDashboard={() => setTab('dashboard')} /> : null}
            {manage ? <StrengthCard manage={manage} /> : null}
            <AtAGlance page={page} />
          </aside>
        </div>
      </main>
    </div>
  );
}
