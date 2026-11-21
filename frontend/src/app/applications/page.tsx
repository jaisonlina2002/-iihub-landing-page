'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import AppShell from '@/shared/layout/AppShell';
import { displayMessage } from '@/shared/api-client/user-message';
import {
  listSentApplications,
  withdrawApplication,
  type SentApplication,
  type ApplicationStatus,
} from '@/features/post/api/applications';
import { postTypeLabel } from '@/features/post/types';

/**
 * "My applications" — the applications the signed-in individual sent, newest
 * first. An application can be withdrawn while it is submitted or shortlisted;
 * a rejected one is final. The org that posted the application hears nothing
 * here: the status changes on this page only, seen when they open it.
 */

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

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

export default function MyApplicationsPage() {
  const [applications, setApplications] = useState<SentApplication[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listSentApplications()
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

  if (error) {
    return (
      <AppShell>
        <section className={`${card} mx-auto max-w-2xl space-y-4 p-6 text-center`}>
          <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            className={`rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 ${focus}`}
          >
            Try again
          </button>
        </section>
      </AppShell>
    );
  }

  if (!applications) {
    return (
      <AppShell>
        <p className="mx-auto max-w-2xl py-10 text-center text-sm text-slate-500">Loading your applications…</p>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        <header className={`${card} p-5 sm:p-6`}>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">My applications</h1>
          <p className="mt-1 text-sm text-slate-600">
            What you applied to, the status of each, and the one that were never answered.
          </p>
        </header>

        {applications.length === 0 ? (
          <section className={`${card} p-6 text-center`}>
            <p className="text-sm text-slate-600">
              Nothing yet. Openings and posts published by organisations and institutions have an Apply button on their page.
            </p>
          </section>
        ) : (
          <ul className="space-y-3">
            {applications.map((application) => (
              <ApplicationRow
                key={application.id}
                application={application}
                onChanged={() => setReload((n) => n + 1)}
              />
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}

function ApplicationRow({
  application,
  onChanged,
}: {
  application: SentApplication;
  onChanged: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canWithdraw = application.status === 'submitted' || application.status === 'shortlisted';

  async function withdraw() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await withdrawApplication(application.id);
      onChanged();
    } catch (err) {
      setError(displayMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`${card} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <Link
            href={`/post/${application.postId}`}
            className={`break-words text-sm font-semibold text-slate-900 hover:underline ${focus}`}
          >
            {application.title?.trim() || 'Untitled post'}
          </Link>
          <p className="mt-0.5 text-xs text-slate-500">
            {postTypeLabel(application.postType) ?? application.postType}
            {application.ownerName ? <> · {application.ownerName}</> : null} · Applied {formatDate(application.appliedAt)}
          </p>
          {application.note ? <p className="mt-2 text-sm text-slate-600">{application.note}</p> : null}
        </div>
        <span className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${PILL[application.status]}`}>
          {PILL_LABEL[application.status]}
        </span>
      </div>

      {canWithdraw ? (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
          {confirming ? (
            <>
              <span className="mr-auto text-sm text-slate-600">Withdraw this application?</span>
              <button
                type="button"
                onClick={() => void withdraw()}
                disabled={busy}
                className="min-h-[40px] rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
              >
                {busy ? 'Withdrawing…' : 'Confirm withdraw'}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={busy}
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Withdraw
            </button>
          )}
        </div>
      ) : null}
      {error ? <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p> : null}
    </li>
  );
}
