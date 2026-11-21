'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { OrgWorkspaceSkeleton } from '@/shared/layout/PageSkeletons';
import { useAccountDetails } from '@/features/identity/components/account/AccountSections';
import { TYPE_LABELS, VerifiedBadge, pagePath } from '@/features/organization/components/OrgPage';
import OrgShell from '@/features/organization/components/OrgShell';
import AccountDetailsTiles from '@/features/identity/components/settings/AccountDetailsTiles';
import LogoCard from '@/features/organization/components/LogoCard';
import { OrgProfileError, getOrgProfile, type OrgProfileView } from '@/features/organization/api/orgProfile';
import { displayMessage } from '@/shared/api-client/user-message';
import { EMAIL_LOCKED_REASON } from '@/features/organization/settings';
import { orgStatus } from '@/features/organization/status';

/**
 * Account settings for an organisation admin: the organisation account (from
 * GET /api/org/profile) and the admin's own sign-in details (the same tiles
 * and /api/account routes individuals use). The email is shown read-only
 * here: it is the proof of the organisation's work domain.
 */

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const linkButton = `inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${focus}`;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-slate-900">{children}</dd>
    </div>
  );
}

export default function OrgAccountSettingsPage() {
  const details = useAccountDetails();
  const [view, setView] = useState<OrgProfileView | null>(null);
  const [error, setError] = useState<OrgProfileError | null>(null);

  useEffect(() => {
    let cancelled = false;
    getOrgProfile()
      .then((data) => !cancelled && setView(data))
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

  if (!view) return shell(<OrgWorkspaceSkeleton label="Loading account settings…" />);

  const status = orgStatus(view.status);
  const publicPath = view.slug ? pagePath({ kind: view.kind, slug: view.slug }) : null;

  return shell(
    <>
      <header className={`${card} p-5 sm:p-6`}>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">Account settings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Your {view.kind === 'institution' ? 'institution' : 'organisation'} account and your own sign-in details.
        </p>
      </header>

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="settings-org">
        <h2 id="settings-org" className="font-heading text-lg font-bold text-slate-900">
          {view.kind === 'institution' ? 'Institution account' : 'Organisation account'}
        </h2>
        <dl className="mt-2 divide-y divide-slate-100">
          <Row label="Name">{view.name}</Row>
          <Row label="Type">{TYPE_LABELS[view.type] ?? view.type}</Row>
          <Row label="Work domain">
            <span className="inline-flex flex-wrap items-center justify-end gap-2">
              {view.domain ?? 'Not set'}
              {view.verified ? <VerifiedBadge domain={view.domain} /> : <span className="text-slate-500">Not verified</span>}
            </span>
          </Row>
          <Row label="Status">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${status.tone}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} aria-hidden="true" />
              {status.label}
            </span>
          </Row>
          <Row label="Contact email">
            {view.profile.contactEmail ?? <span className="font-normal text-muted">Not added</span>}
          </Row>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/org/profile-setup" className={linkButton}>
            Edit profile
          </Link>
          <Link href="/org/verification" className={linkButton}>
            Verification status
          </Link>
          {publicPath ? (
            <Link href={publicPath} className={linkButton}>
              View public page
            </Link>
          ) : null}
        </div>
      </section>

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="settings-me">
        <h2 id="settings-me" className="font-heading mb-3 text-lg font-bold text-slate-900">
          Your sign-in details
        </h2>
        <AccountDetailsTiles details={details} emailLockedReason={EMAIL_LOCKED_REASON} />
      </section>

      <LogoCard />
    </>,
  );
}
