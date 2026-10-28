'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import AppShell from '@/components/app/AppShell';
import { TYPE_LABELS, VerifiedBadge, initials, pagePath } from '@/components/org/OrgPage';
import { orgPreview } from '@/lib/org/preview';
import { OrgProfileError, getOrgProfile, type OrgProfileView } from '@/lib/api/orgProfile';

/**
 * The organisation admin's dashboard: where the account stands, what is left
 * to fill in, and shortcuts. Nothing here is invented: the figures are the
 * account's real status and page completeness. Features that are not built yet
 * are shown with a "Coming soon" label and no numbers.
 */

const FIELD_LABELS: Record<string, string> = {
  about: 'About',
  city: 'City',
  website: 'Website',
  industry: 'Industry',
  sizeBand: 'Company size',
  state: 'State',
};

const STATUS: Record<string, { label: string; tone: string; dot: string; help: string }> = {
  approved: {
    label: 'Approved',
    tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    dot: 'bg-emerald-500',
    help: 'Your page is live for everyone signed in to I2HUB.',
  },
  pending_approval: {
    label: 'Waiting for approval',
    tone: 'bg-amber-50 text-amber-900 ring-amber-200',
    dot: 'bg-amber-500',
    help: 'The platform team is reviewing your organisation. You can keep editing your page.',
  },
  rejected: {
    label: 'Not approved',
    tone: 'bg-rose-50 text-rose-800 ring-rose-200',
    dot: 'bg-rose-500',
    help: 'Your organisation was not approved.',
  },
  suspended: {
    label: 'Suspended',
    tone: 'bg-rose-50 text-rose-800 ring-rose-200',
    dot: 'bg-rose-500',
    help: 'Your organisation is suspended.',
  },
};

const COMING_SOON = [
  { title: 'Openings and challenges', text: 'Post internships, jobs and challenges for students.' },
  { title: 'Applicants', text: 'Review who applied, shortlist and reply.' },
  { title: 'Team', text: 'Invite colleagues to help manage your page.' },
  { title: 'Billing', text: 'Plans and invoices.' },
];

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

export default function OrgDashboardPage() {
  const [view, setView] = useState<OrgProfileView | null>(null);
  const [error, setError] = useState<OrgProfileError | null>(null);

  useEffect(() => {
    let cancelled = false;
    const sample = orgPreview(window.location.search);
    if (sample) {
      setView(sample);
      return;
    }
    getOrgProfile()
      .then((data) => {
        if (!cancelled) setView(data);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(
            e instanceof OrgProfileError
              ? e
              : new OrgProfileError('Something went wrong. Please try again.'),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const shell = (children: React.ReactNode) => (
    <AppShell variant="org">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">{children}</div>
    </AppShell>
  );

  if (error) {
    return shell(
      <section className={`${card} space-y-4 p-6 text-center`}>
        <p role="alert" className="text-sm font-medium text-rose-700">
          {error.message}
        </p>
        <Link
          href="/org/login"
          className="inline-block rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Organisation sign in
        </Link>
      </section>,
    );
  }

  if (!view) return shell(<p className="text-center text-sm text-slate-500">Loading…</p>);

  const status = STATUS[view.status] ?? STATUS.pending_approval;
  const { percent, missing } = view.completeness;
  const publicPath = view.slug ? pagePath({ kind: view.kind, slug: view.slug }) : null;

  return shell(
    <>
      <header className={`${card} flex flex-wrap items-center gap-4 p-5 sm:p-6`}>
        <span
          aria-hidden="true"
          className="font-heading flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-indigo-900 text-lg font-black text-white"
        >
          {initials(view.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Organisation dashboard
          </p>
          <h1 className="font-heading truncate text-2xl font-extrabold tracking-tight text-slate-900">
            {view.name}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span>{TYPE_LABELS[view.type] ?? view.type}</span>
            {view.verified ? <VerifiedBadge domain={view.domain} /> : null}
          </div>
        </div>
        <div className="flex gap-2">
          <Link
            href="/org/profile-setup"
            className={`inline-flex min-h-[44px] items-center rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 hover:bg-indigo-700 ${focus}`}
          >
            Edit profile
          </Link>
          {publicPath ? (
            <Link
              href={publicPath}
              className={`inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${focus}`}
            >
              View public page
            </Link>
          ) : null}
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <section className={`${card} p-5`} aria-labelledby="dash-status">
          <h2 id="dash-status" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Status
          </h2>
          <p className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset ${status.tone}`}>
            <span className={`h-2 w-2 rounded-full ${status.dot}`} aria-hidden="true" />
            {status.label}
          </p>
          <p className="mt-3 text-xs leading-5 text-slate-600">{status.help}</p>
          {view.statusReason ? (
            <p className="mt-2 text-xs leading-5 text-slate-700">Reason: {view.statusReason}</p>
          ) : null}
        </section>

        <section className={`${card} p-5`} aria-labelledby="dash-complete">
          <h2 id="dash-complete" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Page completeness
          </h2>
          <p className="font-heading mt-2 text-4xl font-extrabold text-slate-900">{percent}%</p>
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
        </section>

        <section className={`${card} p-5`} aria-labelledby="dash-domain">
          <h2 id="dash-domain" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Work domain
          </h2>
          <p className="mt-3 break-words text-sm font-semibold text-slate-900">{view.domain ?? 'Not set'}</p>
          <p className="mt-1 text-xs text-slate-600">
            {view.verified ? 'Verified by email code' : 'Not verified'}
          </p>
        </section>
      </div>

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="dash-finish">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="dash-finish" className="font-heading text-lg font-bold text-slate-900">
            Complete your profile
          </h2>
          <Link href="/org/profile-setup" className={`text-sm font-semibold text-indigo-700 hover:underline ${focus}`}>
            Open the form
          </Link>
        </div>
        {missing.length > 0 ? (
          <ul className="mt-3 divide-y divide-slate-100">
            {missing.map((field) => (
              <li key={field}>
                <Link
                  href="/org/profile-setup"
                  className={`group flex min-h-[48px] items-center justify-between gap-3 rounded-lg text-sm text-slate-700 hover:text-slate-900 ${focus}`}
                >
                  <span className="flex items-center gap-3">
                    <span aria-hidden="true" className="h-4 w-4 rounded-full border-2 border-slate-300 group-hover:border-indigo-500" />
                    Add {FIELD_LABELS[field] ?? field}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">&rarr;</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm font-medium text-emerald-700">Everything is filled in. Nice work.</p>
        )}
      </section>

      <section aria-labelledby="dash-soon">
        <h2 id="dash-soon" className="font-heading mb-3 text-lg font-bold text-slate-900">
          What is coming
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {COMING_SOON.map((item) => (
            <div key={item.title} className={`${card} p-5`}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Coming soon
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{item.text}</p>
            </div>
          ))}
        </div>
      </section>
    </>,
  );
}
