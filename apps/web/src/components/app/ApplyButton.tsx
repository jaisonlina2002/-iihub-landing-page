'use client';

import { useEffect, useState } from 'react';

import { getStoredResume, type StoredResume } from '@/lib/api/profileSetup';
import {
  applicationState,
  createApplication,
  ApplicationsError,
  type ApplicationState,
  type ApplicationStatus,
} from '@/lib/api/applications';

/**
 * The Apply action on a post published by an organisation or institution.
 * The server owns every rule (post published, entity-owned, not already
 * applied, applications closed once applyBy passes, a resume on the profile);
 * the screen just renders what the state endpoint answers and opens the
 * dialog on demand. Individuals only — organisations and institutions post,
 * they do not apply.
 */

const PILL: Record<ApplicationStatus, string> = {
  submitted: 'bg-amber-100 text-amber-800 ring-amber-300',
  shortlisted: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  rejected: 'bg-rose-100 text-rose-800 ring-rose-300',
  withdrawn: 'bg-slate-100 text-slate-600 ring-slate-300',
};

const PILL_LABEL: Record<ApplicationStatus, string> = {
  submitted: 'Application submitted',
  shortlisted: 'Shortlisted',
  rejected: 'Not this time',
  withdrawn: 'Withdrawn',
};

const button =
  'inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl bg-[#3525cd] px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#2b1ea8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-60';

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export default function ApplyButton({ post }: { post: { id: string; accountType: string } }) {
  const entityPost = post.accountType === 'organization' || post.accountType === 'institution';
  const [state, setState] = useState<ApplicationState | null>(null);

  useEffect(() => {
    if (!entityPost) return undefined;
    let cancelled = false;
    applicationState(post.id)
      .then((s) => !cancelled && setState(s))
      // If the check fails the button simply does not render; never a fake one.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [post.id, entityPost]);

  if (!entityPost) return null;
  if (!state || !state.applicable) return null;

  if (state.applied && state.status) {
    return (
      <span
        className={`inline-flex min-h-[44px] items-center rounded-xl px-5 text-sm font-semibold ring-1 ring-inset ${PILL[state.status]}`}
      >
        {PILL_LABEL[state.status]}
      </span>
    );
  }

  if (state.closed) {
    return (
      <span className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-slate-50 px-5 text-sm font-semibold text-slate-500">
        Applications closed
      </span>
    );
  }

  return <OpenApplyButton postId={post.id} onApplied={(status) => setState((s) => (s ? { ...s, applied: true, status } : s))} />;
}

function OpenApplyButton({ postId, onApplied }: { postId: string; onApplied: (status: ApplicationStatus) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={button}>
        Apply now
      </button>
      {open ? <ApplyDialog postId={postId} onClose={() => setOpen(false)} onApplied={(status) => { setOpen(false); onApplied(status); }} /> : null}
    </>
  );
}

function ApplyDialog({
  postId,
  onClose,
  onApplied,
}: {
  postId: string;
  onClose: () => void;
  onApplied: (status: ApplicationStatus) => void;
}) {
  const [resume, setResume] = useState<StoredResume | null | undefined>(undefined);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getStoredResume()
      .then((r) => !cancelled && setResume(r))
      .catch(() => !cancelled && setResume(null));
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await createApplication(postId, note);
      onApplied(result.status);
    } catch (err) {
      if (err instanceof ApplicationsError) {
        setError(err.message);
      } else {
        setError('Something went wrong. Please try again.');
      }
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="apply-title" className="font-heading text-lg font-bold text-slate-900">
          Apply to this post
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Applying is free. The organisation sees your profile resume and your note.
        </p>

        {resume === undefined ? (
          <p className="mt-4 text-sm text-slate-500">Loading your resume…</p>
        ) : resume === null ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="font-semibold">You have no resume on your profile.</p>
            <p className="mt-1">
              <a href="/profile-setup" className="font-semibold text-indigo-700 underline hover:no-underline">
                Add one on profile setup
              </a>{' '}
              and come back — it is the only file they will review.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your resume</p>
              <p className="mt-1 break-all text-sm font-medium text-slate-900">{resume.fileName}</p>
              <p className="mt-0.5 text-xs text-slate-500">{formatBytes(resume.sizeBytes)}</p>
            </div>

            <label htmlFor="apply-note" className="mt-4 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              A note for the organisation (optional)
            </label>
            <textarea
              id="apply-note"
              value={note}
              onChange={(event) => setNote(event.target.value.slice(0, 2000))}
              rows={4}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              placeholder="Why you, in a few lines."
            />
            <div className="mt-1 text-right text-xs tabular-nums text-slate-400">{note.length} / 2000</div>

            {error ? (
              <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                Close
              </button>
              <button type="button" onClick={() => void submit()} disabled={busy} className={button}>
                {busy ? 'Applying…' : 'Apply now'}
              </button>
            </div>
          </>
        )}

        {resume === null || resume === undefined ? (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              Close
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
