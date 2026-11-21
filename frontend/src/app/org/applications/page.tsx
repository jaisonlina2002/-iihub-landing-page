'use client';

import { useEffect, useMemo, useState } from 'react';

import OrgShell from '@/features/organization/components/OrgShell';
import { displayMessage } from '@/shared/api-client/user-message';
import {
  applicationResumeUrl,
  listReceivedApplications,
  setApplicationStatus,
  type ReceivedApplication,
  type ApplicationStatus,
} from '@/features/post/api/applications';
import { postTypeLabel } from '@/features/post/types';

/**
 * Applications to the posts this organisation/institution published. The
 * applicant's name, note and live resume when they have one; a two-button
 * decision (shortlist / reject), changeable between those two; a withdrawn
 * application never appears here. Organisations and institutions only — the
 * API answers 403 for individuals, and this screen shows a locked card.
 */

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const smallFocus = focus;

const PILL: Record<ApplicationStatus, string> = {
  submitted: 'bg-amber-100 text-amber-800 ring-amber-300',
  shortlisted: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  rejected: 'bg-rose-100 text-rose-800 ring-rose-300',
  withdrawn: 'bg-slate-100 text-slate-600 ring-slate-300',
};

const PILL_LABEL: Record<ApplicationStatus, string> = {
  submitted: 'Submitted',
  shortlisted: 'Shortlisted',
  rejected: 'Not this time',
  withdrawn: 'Withdrawn',
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function OrgApplicationsPage() {
  const [applications, setApplications] = useState<ReceivedApplication[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listReceivedApplications()
      .then((data) => !cancelled && (setApplications(data.applications), setError(null)))
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(displayMessage(err, 'Something went wrong. Please try again.'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const groups = useMemo(() => {
    if (!applications) return [];
    const byPost = new Map<string, { postTitle: string | null; postType: string; items: ReceivedApplication[] }>();
    for (const application of applications) {
      const key = application.postId;
      const group = byPost.get(key) ?? { postTitle: application.postTitle, postType: application.postType, items: [] };
      group.items.push(application);
      byPost.set(key, group);
    }
    return Array.from(byPost.entries());
  }, [applications]);

  if (error) {
    return (
      <OrgShell>
        <section className={`${card} space-y-4 p-6 text-center`}>
          <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            className={`rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 ${smallFocus}`}
          >
            Try again
          </button>
        </section>
      </OrgShell>
    );
  }

  if (!applications) {
    return <OrgShell><p className="py-10 text-center text-sm text-slate-500">Loading applications…</p></OrgShell>;
  }

  return (
    <OrgShell>
      <header className={`${card} p-5 sm:p-6`}>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">Applications</h1>
        <p className="mt-1 text-sm text-slate-600">
          What came in on your posts. Shortlist or reject; withdrawn applications never appear here.
        </p>
      </header>

      {applications.length === 0 ? (
        <section className={`${card} p-6 text-center`}>
          <p className="text-sm text-slate-600">No applications yet.</p>
        </section>
      ) : (
        <div className="space-y-4">
          {groups.map(([postId, group]: [string, { postTitle: string | null; postType: string; items: ReceivedApplication[] }]) => (
            <section key={postId} className={`${card} p-5 sm:p-6`} aria-labelledby={`post-${postId}`}>
              <h2 id={`post-${postId}`} className="break-words text-lg font-bold text-slate-900">
                {group.postTitle?.trim() || 'Untitled post'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {postTypeLabel(group.postType) ?? group.postType} ·{' '}
                <span>{`${group.items.length} application${group.items.length === 1 ? '' : 's'}`}</span>
              </p>
              <ul className="mt-4 divide-y divide-slate-100">
                {group.items.map((application) => (
                  <ApplicationRow key={application.id} application={application} onChanged={() => setReload((n) => n + 1)} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </OrgShell>
  );
}

function ApplicationRow({
  application,
  onChanged,
}: {
  application: ReceivedApplication;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(status: 'shortlisted' | 'rejected') {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await setApplicationStatus(application.id, status);
      onChanged();
    } catch (err) {
      setError(displayMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-slate-900">
            {application.applicantName?.trim() || application.applicantUsername || 'Unnamed applicant'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Applied {formatDate(application.appliedAt)}</p>
          {application.note ? (
            <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{application.note}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            {application.hasResume ? (
              <a
                href={applicationResumeUrl(application.id)}
                className={`text-sm font-semibold text-indigo-700 hover:underline ${smallFocus}`}
              >
                View resume
              </a>
            ) : (
              <span className="text-xs text-slate-500">Resume removed by the applicant</span>
            )}
            {application.applicantUsername ? (
              <span className="text-xs text-slate-400">@{application.applicantUsername}</span>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${PILL[application.status]}`}>
            {PILL_LABEL[application.status]}
          </span>
          <div className="flex items-center gap-1.5">
            {application.status !== 'shortlisted' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void decide('shortlisted')}
                className="min-h-[36px] rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
              >
                Shortlist
              </button>
            ) : null}
            {application.status !== 'rejected' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void decide('rejected')}
                className="min-h-[36px] rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
              >
                Reject
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {error ? <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p> : null}
    </li>
  );
}
