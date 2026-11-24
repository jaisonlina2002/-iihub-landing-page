'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import AppShell from '@/shared/layout/AppShell';
import { SkeletonLine, SkeletonRegion } from '@/shared/ui/Skeleton';
import {
  acceptInvite,
  associationError,
  declineInvite,
  fetchMyAssociations,
  relationshipLabel,
  withdrawAssociation,
  type Association,
  type MyAssociation,
} from '@/features/organization/api/associations';
import { formatDate } from '@/features/organization/status';
import { errorStatus } from '@/shared/api-client/client';

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const primary = `inline-flex min-h-[40px] items-center rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 ${focus}`;
const secondary = `inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 ${focus}`;

/** How each state reads, from the person's side. */
function stateOf(a: Association): { label: string; tone: string } {
  if (a.status === 'active') return { label: 'Confirmed', tone: 'bg-emerald-100 text-emerald-800 ring-emerald-300' };
  if (a.status === 'pending') {
    return a.initiatedBy === 'institution'
      ? { label: 'Invite to answer', tone: 'bg-indigo-100 text-indigo-800 ring-indigo-300' }
      : { label: 'Request sent', tone: 'bg-amber-100 text-amber-800 ring-amber-300' };
  }
  if (a.status === 'rejected') {
    return a.endedBy === 'student'
      ? { label: 'You declined', tone: 'bg-slate-100 text-slate-600 ring-slate-300' }
      : { label: 'Not confirmed', tone: 'bg-rose-100 text-rose-800 ring-rose-300' };
  }
  return a.endedBy === 'institution'
    ? { label: 'Removed by institution', tone: 'bg-slate-100 text-slate-600 ring-slate-300' }
    : { label: 'You left', tone: 'bg-slate-100 text-slate-600 ring-slate-300' };
}

/**
 * "My institutions": every institution the person is linked with, newest
 * change first. Here they answer an institution's invite, cancel a request
 * still waiting, or leave a confirmed one, all in one step. Ended links stay
 * listed for a year as history, then are deleted.
 */
export default function MyInstitutionsPage() {
  const [rows, setRows] = useState<MyAssociation[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback((after: string | null) => {
    setLoading(true);
    setError(null);
    fetchMyAssociations(after)
      .then((data) => {
        setRows((current) => (after ? [...current, ...data.associations] : data.associations));
        setCursor(data.nextCursor);
      })
      .catch((e: unknown) =>
        setError(
          errorStatus(e) === 401
            ? 'Please sign in again.'
            : errorStatus(e) === 403
              ? 'This page is for personal accounts.'
              : 'Your institutions could not be loaded. Please try again.',
        ),
      )
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => load(null), [load]);

  const act = async (row: MyAssociation, action: () => Promise<Association>, done: string) => {
    setBusy(row.id);
    setNotice(null);
    try {
      const updated = await action();
      setRows((current) => current.map((r) => (r.id === row.id ? { ...r, ...updated } : r)));
      setNotice(done);
    } catch (e) {
      setNotice(associationError(e, 'That could not be done. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        <header className={`${card} p-5 sm:p-6`}>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">My institutions</h1>
          <p className="mt-1 text-sm text-slate-600">
            Colleges and universities that confirm you as a student, alumni, faculty or scholar. A confirmed institution
            sees your name, photo and how you are related, nothing more. You can leave at any time.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            To ask to join, open the institution&apos;s page and use <strong>Ask to join</strong>.{' '}
            <Link href="/privacy" className={`underline ${focus}`}>
              Privacy notice
            </Link>
          </p>
        </header>

        {notice ? (
          <p role="status" className={`${card} p-4 text-sm text-slate-800`}>
            {notice}
          </p>
        ) : null}

        {error ? (
          <section className={`${card} space-y-3 p-5`}>
            <p role="alert" className="text-sm text-rose-700">{error}</p>
            {error.startsWith('Your institutions') ? (
              <button type="button" onClick={() => load(null)} className={secondary}>
                Try again
              </button>
            ) : null}
          </section>
        ) : !loading && rows.length === 0 ? (
          <section className={`${card} p-6 text-center`}>
            <p className="text-sm text-slate-600">
              No institutions yet. Open your college&apos;s page on IIHub and ask to join, or accept an invite when one
              arrives.
            </p>
          </section>
        ) : (
          <ul className="space-y-3">
            {rows.map((row) => {
              const state = stateOf(row);
              const pageHref = row.institution.slug ? `/institution/${row.institution.slug}` : null;
              return (
                <li key={row.id} className={`${card} p-4 sm:p-5`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      {pageHref ? (
                        <Link href={pageHref} className={`text-sm font-semibold text-slate-900 hover:underline ${focus}`}>
                          {row.institution.name}
                        </Link>
                      ) : (
                        <p className="text-sm font-semibold text-slate-900">{row.institution.name}</p>
                      )}
                      <p className="text-xs text-slate-600">
                        {relationshipLabel(row.relationshipType)} · {formatDate(row.updatedAt)}
                      </p>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${state.tone}`}>
                      {state.label}
                    </span>
                  </div>

                  {row.status === 'pending' && row.initiatedBy === 'institution' ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy === row.id}
                        className={primary}
                        aria-label={`Accept invite from ${row.institution.name}`}
                        onClick={() => act(row, () => acceptInvite(row.id), `${row.institution.name} now confirms you.`)}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busy === row.id}
                        className={secondary}
                        aria-label={`Decline invite from ${row.institution.name}`}
                        onClick={() => act(row, () => declineInvite(row.id), 'Invite declined.')}
                      >
                        Decline
                      </button>
                    </div>
                  ) : row.status === 'pending' ? (
                    <div className="mt-3">
                      <button
                        type="button"
                        disabled={busy === row.id}
                        className={secondary}
                        aria-label={`Cancel request to ${row.institution.name}`}
                        onClick={() => act(row, () => withdrawAssociation(row.id), 'Request cancelled.')}
                      >
                        Cancel request
                      </button>
                    </div>
                  ) : row.status === 'active' ? (
                    <div className="mt-3">
                      <button
                        type="button"
                        disabled={busy === row.id}
                        className={secondary}
                        aria-label={`Leave ${row.institution.name}`}
                        onClick={() =>
                          act(row, () => withdrawAssociation(row.id), `You are no longer listed by ${row.institution.name}.`)
                        }
                      >
                        Leave
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {loading ? (
          <SkeletonRegion label="Loading your institutions…" testId="institutions-skeleton">
            <ul className="space-y-3">
              {[0, 1].map((i) => (
                <li key={i} className={`${card} space-y-1.5 p-5`}>
                  <SkeletonLine className="h-3.5 w-2/5" />
                  <SkeletonLine soft className="h-3 w-1/4" />
                </li>
              ))}
            </ul>
          </SkeletonRegion>
        ) : null}
        {cursor && !loading ? (
          <button type="button" onClick={() => load(cursor)} className={secondary}>
            Show more
          </button>
        ) : null}
      </div>
    </AppShell>
  );
}
