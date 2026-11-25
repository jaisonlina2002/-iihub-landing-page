'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Inbox, Send } from 'lucide-react';

import AppShell from '@/shared/layout/AppShell';
import { displayMessage } from '@shared/api/user-message';
import {
  applicationResumeUrl,
  listReceivedApplications,
  listSentApplications,
  withdrawApplication,
  type ApplicationStatus,
  type ReceivedApplication,
  type SentApplication,
} from '@/features/post/api/applications';
import { personHref } from '@/features/profile/api/people';
import { postTypeLabel } from '@/features/post/types';

/**
 * "Application" — both sides of the apply flow for the signed-in person:
 * what they sent ("My Apply") and what came in on their own posts
 * ("My Post Apply"). Each row carries the full application context.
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

type Tab = 'sent' | 'received';

export default function ApplicationPage() {
  const [sent, setSent] = useState<SentApplication[] | null>(null);
  const [received, setReceived] = useState<ReceivedApplication[] | null>(null);
  const [tab, setTab] = useState<Tab>('sent');
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listSentApplications()
      .then((data) => {
        if (!cancelled) setSent(data.applications);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(displayMessage(err, 'Something went wrong. Please try again.'));
      });
    listReceivedApplications()
      .then((data) => {
        if (!cancelled) setReceived(data.applications);
      })
      .catch(() => {
        // An account with no own openings simply has no incoming applications.
        if (!cancelled) setReceived([]);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const loading = sent === null || received === null;

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <header className={card + ' p-5 sm:p-6'}>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">Application</h1>
          <p className="mt-1 text-sm text-slate-600">
            Everything you applied to, and everyone who applied to your own posts.
          </p>
        </header>

        {error ? (
          <section className={`${card} p-6 text-center`}>
            <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>
            <button
              type="button"
              onClick={() => { setError(null); setReload((n) => n + 1); }}
              className={`mt-3 min-h-[44px] rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 ${focus}`}
            >
              Try again
            </button>
          </section>
        ) : null}

        {!error && loading ? (
          <p className="py-10 text-center text-sm text-slate-500">Loading your applications…</p>
        ) : null}

        {!error && !loading ? (
          <>
            <div role="tablist" aria-label="Application sections" className="flex flex-col gap-2 sm:flex-row">
              <TabButton active={tab === 'sent'} onClick={() => setTab('sent')} icon={Send} label="My Apply" count={sent.length} />
              <TabButton active={tab === 'received'} onClick={() => setTab('received')} icon={Inbox} label="My Post Apply" count={received.length} />
            </div>

            {tab === 'sent' ? (
              <section role="tabpanel" aria-label="My Apply" className="space-y-3">
                {sent.length === 0 ? (
                  <p className={`${card} p-6 text-center text-sm text-slate-600`}>
                    Nothing yet. Openings and posts published by organisations and institutions have an Apply button on their page.
                  </p>
                ) : (
                  sent.map((application) => (
                    <SentApplicationRow
                      key={application.id}
                      application={application}
                      onChanged={() => setReload((n) => n + 1)}
                    />
                  ))
                )}
              </section>
            ) : (
              <section role="tabpanel" aria-label="My Post Apply" className="space-y-3">
                {received.length === 0 ? (
                  <p className={`${card} p-6 text-center text-sm text-slate-600`}>
                    No one has applied to your posts yet.
                  </p>
                ) : (
                  received.map((application) => <ReceivedApplicationRow key={application.id} application={application} />)
                )}
              </section>
            )}
          </>
        ) : null}
      </div>
    </AppShell>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Send;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 text-sm font-bold ${focus} ${
        active ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
      {label} <span className="tabular-nums opacity-80">({count})</span>
    </button>
  );
}

function StatusPill({ status }: { status: ApplicationStatus }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${PILL[status]}`}>
      {PILL_LABEL[status]}
    </span>
  );
}

function SentApplicationRow({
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
    <article className={`${card} p-4 sm:p-5`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <Link href={`/post/${application.postId}`} className={`block break-words text-sm font-semibold text-slate-900 hover:underline ${focus}`}>
            {application.title?.trim() || 'Untitled post'}
          </Link>
          <p className="text-xs text-slate-500">
            {postTypeLabel(application.postType) ?? application.postType}
            {application.ownerName ? <> · {application.ownerName}</> : null} · Applied {formatDate(application.appliedAt)}
          </p>
          {application.summary ? <p className="text-sm leading-5 text-slate-600">{application.summary}</p> : null}
          {application.note ? (
            <p className="whitespace-pre-wrap break-words text-sm leading-5 text-slate-700">
              <span className="font-semibold">Your application: </span>{application.note}
            </p>
          ) : null}
        </div>
        <StatusPill status={application.status} />
      </div>

      {canWithdraw ? (
        <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-end">
          {confirming ? (
            <>
              <span className="mr-auto text-sm text-slate-600">Withdraw this application?</span>
              <button
                type="button"
                onClick={() => void withdraw()}
                disabled={busy}
                className="min-h-[44px] rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
              >
                {busy ? 'Withdrawing…' : 'Confirm withdraw'}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={busy}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Withdraw
            </button>
          )}
        </div>
      ) : null}
      {error ? <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p> : null}
    </article>
  );
}

function ReceivedApplicationRow({ application }: { application: ReceivedApplication }) {
  const profile = application.applicantUsername?.trim()
    ? personHref(application.applicantUsername)
    : null;
  return (
    <article className={`${card} p-4 sm:p-5`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          {profile ? (
            <Link href={profile} className={`block break-words text-sm font-semibold text-slate-900 hover:underline ${focus}`}>
              {application.applicantName || `@${application.applicantUsername}`}
            </Link>
          ) : (
            <p className="text-sm font-semibold text-slate-900">{application.applicantName || 'Applicant'}</p>
          )}
          <p className="text-xs text-slate-500">Applied {formatDate(application.appliedAt)}</p>
          {application.applicantSummary ? <p className="text-sm leading-5 text-slate-600">{application.applicantSummary}</p> : null}
          <p className="text-sm text-slate-700">
            <span className="font-semibold">For: </span>
            <Link href={`/post/${application.postId}`} className={`hover:underline ${focus}`}>
              {application.postTitle?.trim() || postTypeLabel(application.postType) || 'Your post'}
            </Link>
            <span className="text-slate-500"> · {postTypeLabel(application.postType) ?? application.postType}</span>
          </p>
          {application.postSummary ? <p className="text-sm leading-5 text-slate-600">{application.postSummary}</p> : null}
          {application.note ? (
            <p className="whitespace-pre-wrap break-words text-sm leading-5 text-slate-700">
              <span className="font-semibold">Application: </span>{application.note}
            </p>
          ) : null}
          {application.hasResume ? (
            <a href={applicationResumeUrl(application.id)} className={`inline-flex min-h-[44px] items-center text-sm font-semibold text-indigo-700 hover:underline ${focus}`}>
              View resume
            </a>
          ) : null}
        </div>
        <StatusPill status={application.status} />
      </div>
    </article>
  );
}
