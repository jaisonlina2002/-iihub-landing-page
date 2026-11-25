'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';

import {
  actionsFor,
  decidePlatformOrganisation,
  listPlatformOrganisations,
  needsReason,
  ORG_REVIEW_STATUSES,
  platformLogout,
  PlatformSessionExpiredError,
  type DecisionAction,
  type OrgKindParam,
  type OrgReviewStatus,
  type ReviewRow,
} from '@/features/platform/api/platform';
import { getErrorMessage } from '@/shared/api-client/client';

type StatusFilter = OrgReviewStatus | '';
type KindFilter = OrgKindParam | '';

const statusLabel: Record<string, string> = {
  pending_approval: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

const actionLabel: Record<string, string> = {
  approve: 'Approve',
  reject: 'Reject',
  suspend: 'Suspend',
  reinstate: 'Reinstate',
};

/** The missing half of the platform-admin flow: list the queue and decide. */
export default function PlatformReviewPage() {
  const router = useRouter();
  const [status, setStatus] = useState<StatusFilter>('pending_approval');
  const [kind, setKind] = useState<KindFilter>('');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reasonFor, setReasonFor] = useState<string | null>(null);
  const [reasonAction, setReasonAction] = useState<DecisionAction | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await listPlatformOrganisations({
        ...(status ? { status } : {}),
        ...(kind ? { kind } : {}),
        ...(query.trim() ? { q: query.trim() } : {}),
      });
      setRows(page.items);
    } catch (cause) {
      if (cause instanceof PlatformSessionExpiredError) {
        router.push('/platform/login');
        return;
      }
      setError(getErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [status, kind, query, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(row: ReviewRow, action: DecisionAction, why?: string) {
    setBusy(true);
    setError(null);
    try {
      await decidePlatformOrganisation(row.kind, row.id, action as never, why);
      setReasonFor(null);
      setReason('');
      await load();
    } catch (cause) {
      if (cause instanceof PlatformSessionExpiredError) {
        router.push('/platform/login');
        return;
      }
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function choose(row: ReviewRow, action: DecisionAction) {
    if (needsReason(action)) {
      setReasonFor(`${row.kind}:${row.id}`);
      setReasonAction(action);
      setReason('');
      return;
    }
    void decide(row, action);
  }

  function confirmReason(row: ReviewRow, event: FormEvent) {
    event.preventDefault();
    if (!reasonAction) return;
    if (!reason.trim()) {
      setError('Say why: a reason is required for this action.');
      return;
    }
    void decide(row, reasonAction, reason);
  }

  async function signOut() {
    await platformLogout();
    router.push('/platform/login');
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900">Organisation review</h1>
          <p className="mt-1 text-sm text-slate-600">Approve, reject, suspend or reinstate pages.</p>
        </div>
        <button type="button" onClick={signOut} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
          Sign out
        </button>
      </div>

      <div className="mt-8 grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-semibold text-slate-700">
          Status
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as StatusFilter)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All</option>
            {ORG_REVIEW_STATUSES.map((value) => (
              <option key={value} value={value}>{statusLabel[value]}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Kind
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value as KindFilter)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All</option>
            <option value="organization">Organisations</option>
            <option value="institution">Institutions</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Search
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name or domain"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
      </div>

      {error ? (
        <p role="alert" className="mt-6 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
      ) : null}
      {loading ? <p className="mt-6 text-sm text-slate-600">Loading…</p> : null}
      {!loading && rows.length === 0 ? <p className="mt-6 text-sm text-slate-600">Nothing to review.</p> : null}

      <ul className="mt-6 space-y-3">
        {rows.map((row) => {
          const key = `${row.kind}:${row.id}`;
          return (
            <li key={key} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="break-words text-base font-bold text-slate-900">{row.name}</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {row.kind === 'institution' ? 'Institution' : 'Organisation'}
                    {row.domain ? ` · ${row.domain}` : ''}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Status: {statusLabel[row.status] ?? row.status}</p>
                  {row.statusReason ? (
                    <p className="mt-2 break-words text-sm text-slate-700">Reason: {row.statusReason}</p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {actionsFor(row.status).map((action) => (
                    <button
                      key={action}
                      type="button"
                      disabled={busy}
                      onClick={() => choose(row, action)}
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 disabled:opacity-60"
                    >
                      {actionLabel[action]}
                    </button>
                  ))}
                </div>
              </div>

              {reasonFor === key ? (
                <form onSubmit={(event) => confirmReason(row, event)} className="mt-4">
                  <label className="block text-xs font-semibold text-slate-700">
                    Why?
                    <textarea
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      maxLength={1000}
                      rows={2}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <button type="submit" disabled={busy} className="mt-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">
                    Save decision
                  </button>
                </form>
              ) : null}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
