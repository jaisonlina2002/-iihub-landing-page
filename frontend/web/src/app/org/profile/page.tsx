'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { OrgWorkspaceSkeleton } from '@/shared/layout/PageSkeletons';
import { TYPE_LABELS, VerifiedBadge, initials, pagePath } from '@/features/organization/components/OrgPage';
import OrgShell from '@/features/organization/components/OrgShell';
import { OrgProfileError, getOrgProfile, type OrgProfileView } from '@/features/organization/api/orgProfile';
import { displayMessage } from '@shared/api/user-message';
import { orgPreview } from '@/features/organization/preview';
import { orgStatus } from '@/features/organization/status';
import PatentStatsForm from '@/features/organization/components/academic/PatentStats';

/**
 * The organisation profile inside the workspace: everything saved through
 * GET /api/org/profile, read-only, in sections. Editing stays in the existing
 * three-step wizard (/org/profile-setup), which saves through PUT
 * /api/org/profile - so there is one form and one set of validation rules.
 */

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

const MISSING_LABELS: Record<string, string> = {
  about: 'About',
  city: 'City',
  website: 'Website',
  industry: 'Industry',
  sizeBand: 'Company size',
  state: 'State',
};

/** A link only for absolute http(s) URLs (the API already enforces this). */
const safeUrl = (value: string | null) => (value && /^https?:\/\//i.test(value) ? value : null);

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 text-sm sm:flex-row sm:flex-wrap sm:justify-between sm:gap-x-4 sm:gap-y-1">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-slate-900 sm:text-right">{children}</dd>
    </div>
  );
}

const notAdded = <span className="font-normal text-muted">Not added</span>;
const text = (value: string | number | null) => (value === null || value === '' ? notAdded : String(value));

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className={`${card} p-5 sm:p-6`} aria-labelledby={id}>
      <h2 id={id} className="font-heading text-lg font-bold text-slate-900">
        {title}
      </h2>
      <dl className="mt-2 divide-y divide-slate-100">{children}</dl>
    </section>
  );
}

export default function OrgProfilePage() {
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
          setError(e instanceof OrgProfileError ? e : new OrgProfileError('Something went wrong. Please try again.'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const shell = (children: ReactNode) => <OrgShell>{children}</OrgShell>;

  if (error) {
    return shell(
      <section className={`${card} space-y-4 p-6 text-center`}>
        <p role="alert" className="text-sm font-medium text-rose-700">
          {displayMessage(error)}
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

  if (!view) return shell(<OrgWorkspaceSkeleton label="Loading your profile…" />);

  const p = view.profile;
  const isOrg = view.kind === 'organization';
  const status = orgStatus(view.status);
  const publicPath = view.slug ? pagePath({ kind: view.kind, slug: view.slug }) : null;
  const website = safeUrl(p.website);
  const linkedin = safeUrl(p.linkedinUrl);
  const { percent, missing } = view.completeness;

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
            {isOrg ? 'Organisation profile' : 'Institution profile'}
          </p>
          <h1 className="font-heading truncate text-2xl font-extrabold tracking-tight text-slate-900">{view.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span>{TYPE_LABELS[view.type] ?? view.type}</span>
            {view.verified ? <VerifiedBadge domain={view.domain} /> : null}
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${status.tone}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} aria-hidden="true" />
              {status.label}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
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

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="profile-complete">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="profile-complete" className="font-heading text-lg font-bold text-slate-900">
            Profile completeness: {percent}%
          </h2>
        </div>
        <div
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Profile completeness"
          className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"
        >
          <div className="h-full rounded-full bg-indigo-600" style={{ width: `${percent}%` }} />
        </div>
        {missing.length > 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            Still to add: {missing.map((field) => MISSING_LABELS[field] ?? field).join(', ')}.
          </p>
        ) : (
          <p className="mt-3 text-sm font-medium text-emerald-700">Everything is filled in.</p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="profile-about" title="About">
          {isOrg ? <Field label="Tagline">{text(p.tagline)}</Field> : null}
          <Field label="About">{text(p.about)}</Field>
        </Section>

        <Section id="profile-details" title="Details">
          <Field label="Type">{TYPE_LABELS[view.type] ?? view.type}</Field>
          {isOrg ? (
            <>
              <Field label="Industry">{text(p.industry)}</Field>
              <Field label="Company size">{p.sizeBand ? `${p.sizeBand} people` : notAdded}</Field>
              <Field label="Founded">{text(p.foundedYear)}</Field>
            </>
          ) : (
            <>
              <Field label="Accreditation">{text(p.accreditation)}</Field>
              <Field label="Established">{text(p.establishedYear)}</Field>
            </>
          )}
        </Section>

        <Section id="profile-location" title="Location">
          {isOrg ? <Field label="Address">{text(p.address)}</Field> : null}
          <Field label="City">{text(p.city)}</Field>
          {isOrg ? null : <Field label="State">{text(p.state)}</Field>}
        </Section>

        <Section id="profile-contact" title="Contact and links">
          <Field label="Work domain">{text(view.domain)}</Field>
          <Field label="Contact email">{text(p.contactEmail)}</Field>
          <Field label="Website">
            {website ? (
              <a href={website} target="_blank" rel="noopener noreferrer" className={`text-indigo-700 hover:underline ${focus}`}>
                {website}
              </a>
            ) : (
              notAdded
            )}
          </Field>
          <Field label="LinkedIn">
            {linkedin ? (
              <a href={linkedin} target="_blank" rel="noopener noreferrer" className={`text-indigo-700 hover:underline ${focus}`}>
                {linkedin}
              </a>
            ) : (
              notAdded
            )}
          </Field>
        </Section>
      </div>

      {/* Institutions report their patent figures here; the dashboard shows them. */}
      {isOrg ? null : <PatentStatsForm />}

      <p className="text-xs text-slate-500">
        Logo upload, registration number, country and a contact phone number are not part of the profile yet.
      </p>
    </>,
  );
}
