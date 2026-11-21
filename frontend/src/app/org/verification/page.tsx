'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { OrgWorkspaceSkeleton } from '@/shared/layout/PageSkeletons';
import OrgShell from '@/features/organization/components/OrgShell';
import { OrgProfileError, getOrgVerification, type OrgVerification } from '@/features/organization/api/orgProfile';
import { displayMessage } from '@/shared/api-client/user-message';
import { orgVerificationPreview } from '@/features/organization/preview';
import { activityText, formatDate, orgStatus } from '@/features/organization/status';

/**
 * Verification status (GET /api/org/verification). Read-only by design: the
 * approved workflow (M2-5-02) verifies an organisation by its work-email
 * domain, and only the I2HUB team can approve, reject, suspend or reinstate.
 * There are no documents to submit, so none are asked for.
 */

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';

/** What the admin can do next, for each status. Nothing here changes the status. */
const NEXT_STEP: Record<string, string> = {
  approved: 'Nothing to do. Your organisation is verified and its page is live.',
  pending_approval: 'Nothing to do yet. The I2HUB team reviews new organisations; you can keep editing your page meanwhile.',
  rejected:
    'Check the reason above. The I2HUB team can reconsider a rejected organisation; update your profile so it matches your work domain.',
  suspended: 'Check the reason above. Only the I2HUB team can reinstate a suspended organisation.',
};

export default function OrgVerificationPage() {
  const [data, setData] = useState<OrgVerification | null>(null);
  const [error, setError] = useState<OrgProfileError | null>(null);

  useEffect(() => {
    let cancelled = false;
    const sample = orgVerificationPreview(window.location.search);
    if (sample) {
      setData(sample);
      return;
    }
    getOrgVerification()
      .then((result) => {
        if (!cancelled) setData(result);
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

  const shell = (children: React.ReactNode) => <OrgShell>{children}</OrgShell>;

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

  if (!data) return shell(<OrgWorkspaceSkeleton label="Loading verification status…" />);

  const status = orgStatus(data.status);

  return shell(
    <>
      <header className={`${card} p-5 sm:p-6`}>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Verification status</p>
        <h1 className="font-heading mt-1 text-2xl font-extrabold tracking-tight text-slate-900">{status.label}</h1>
        <p className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset ${status.tone}`}>
          <span className={`h-2 w-2 rounded-full ${status.dot}`} aria-hidden="true" />
          {status.label}
        </p>
        <p className="mt-3 text-sm text-slate-600">{status.help}</p>
        {data.statusReason ? (
          <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
            Reason from the I2HUB team: {data.statusReason}
          </p>
        ) : null}
        <p className="mt-3 text-sm text-slate-700">
          <span className="font-semibold">What to do next: </span>
          {NEXT_STEP[data.status] ?? NEXT_STEP.pending_approval}
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={`${card} p-5 sm:p-6`} aria-labelledby="verif-how">
          <h2 id="verif-how" className="font-heading text-lg font-bold text-slate-900">
            How verification works
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            I2HUB verifies {data.kind === 'institution' ? 'an institution' : 'an organisation'} by its work email
            domain: the code we emailed to your work address proves you control it. No documents are needed.
          </p>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-slate-500">Work domain</dt>
              <dd className="font-semibold text-slate-900">{data.domain ?? 'Not set'}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-slate-500">Domain verified</dt>
              <dd className="font-semibold text-slate-900">
                {data.verified
                  ? data.domainVerifiedAt
                    ? `Yes, on ${formatDate(data.domainVerifiedAt)}`
                    : 'Yes'
                  : 'Not yet'}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-slate-500">Registered</dt>
              <dd className="font-semibold text-slate-900">{formatDate(data.registeredAt)}</dd>
            </div>
          </dl>
        </section>

        <section className={`${card} p-5 sm:p-6`} aria-labelledby="verif-history">
          <h2 id="verif-history" className="font-heading text-lg font-bold text-slate-900">
            History
          </h2>
          {data.history.length === 0 ? (
            <p className="mt-2 text-sm text-slate-600">No history recorded yet.</p>
          ) : (
            <ol className="mt-2 divide-y divide-slate-100">
              {data.history.map((event, index) => (
                <li key={`${event.kind}-${event.at}-${index}`} className="py-2.5 text-sm">
                  <p className="text-slate-800">{activityText(event, data.kind)}</p>
                  {event.reason ? <p className="text-xs text-slate-600">Reason: {event.reason}</p> : null}
                  <p className="text-xs text-slate-500">{formatDate(event.at)}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>,
  );
}
