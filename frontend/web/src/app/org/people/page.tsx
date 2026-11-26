'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import AppShell from '@/shared/layout/AppShell';
import OrgWorkspace from '@/features/organization/components/OrgWorkspace';
import { SkeletonLine, SkeletonRegion } from '@/shared/ui/Skeleton';
import { personLine } from '@/features/organization/components/PeopleTab';
import { fetchMyPagePeople, removePagePerson, type AdminPerson, type PageKind } from '@/features/organization/api/affiliations';
import { errorStatus } from '@/shared/api-client/client';
import VerifiedTick from '@/shared/ui/VerifiedTick';

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const formatNumber = (n: number) => n.toLocaleString('en-IN');

/**
 * The page admin's People list: the people who linked their profile to this
 * organisation or institution. Same rule as the public tab - private profiles
 * and people under 18 (or of unknown age) are counted but never shown, not
 * even to the admin (docs/legal/india-privacy-baseline.md rules 4 and 5).
 * Removing someone unlinks them for good: their profile keeps the entry as
 * plain text and they cannot link this page again.
 */
export default function OrgPeoplePage() {
  const [people, setPeople] = useState<AdminPerson[]>([]);
  const [kind, setKind] = useState<PageKind>('organization');
  const [counts, setCounts] = useState<{ current: number; past: number } | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback((after: string | null) => {
    setLoading(true);
    setError(null);
    fetchMyPagePeople(after)
      .then((data) => {
        setKind(data.page.kind);
        setCounts(data.counts);
        setPeople((current) => (after ? [...current, ...data.people] : data.people));
        setCursor(data.nextCursor);
      })
      .catch((e: unknown) =>
        setError(
          errorStatus(e) === 401 || errorStatus(e) === 403
            ? 'Please sign in to your organisation account.'
            : 'People could not be loaded. Please try again.',
        ),
      )
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => load(null), [load]);

  const remove = async (person: AdminPerson) => {
    setBusy(person.userId);
    setNotice(null);
    try {
      await removePagePerson(person.userId);
      setPeople((current) => current.filter((p) => p.userId !== person.userId));
      setCounts((c) =>
        c ? { current: c.current - (person.current ? 1 : 0), past: c.past - (person.current ? 0 : 1) } : c,
      );
      setNotice(`${person.fullName} was removed from your page.`);
    } catch {
      setNotice('That person could not be removed. Please try again.');
    } finally {
      setBusy(null);
      setConfirming(null);
    }
  };

  const isOrg = kind === 'organization';

  return (
    <AppShell variant="org">
      <OrgWorkspace>
        <header className={`${card} p-5 sm:p-6`}>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">People</h1>
          <p className="mt-1 text-sm text-slate-600">
            {isOrg ? 'Employees' : 'Students, alumni and staff'} who added your page to their profile. They show on your
            page&apos;s People tab right away, as on LinkedIn. Remove anyone who does not belong.
          </p>
          {counts ? (
            <dl className="mt-4 flex flex-wrap gap-6">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current</dt>
                <dd className="font-heading text-3xl font-extrabold tabular-nums text-slate-900">{formatNumber(counts.current)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{isOrg ? 'Former' : 'Alumni and former'}</dt>
                <dd className="font-heading text-3xl font-extrabold tabular-nums text-slate-900">{formatNumber(counts.past)}</dd>
              </div>
            </dl>
          ) : !error ? (
            // The two counts' place, so the header does not grow when they arrive.
            <div aria-hidden="true" className="mt-4 flex flex-wrap gap-6">
              {[0, 1].map((i) => (
                <div key={i} className="space-y-2">
                  <SkeletonLine soft className="h-3 w-16" />
                  <SkeletonLine className="h-8 w-14" />
                </div>
              ))}
            </div>
          ) : null}
        </header>

        {notice ? (
          <p role="status" className={`${card} p-4 text-sm text-slate-800`}>
            {notice}
          </p>
        ) : null}

        <section className={`${card} p-5 sm:p-6`} aria-labelledby="people-list">
          <h2 id="people-list" className="font-heading text-lg font-bold text-slate-900">
            Linked profiles
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Private profiles and people under 18 are included in the counts above but are not shown here, to protect their
            privacy.
          </p>
          {error ? (
            <div className="mt-3 space-y-3">
              <p role="alert" className="text-sm text-rose-700">{error}</p>
              {error.startsWith('Please sign in') ? (
                <Link href="/org/login" className={`inline-flex rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white ${focus}`}>
                  Organisation sign in
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => load(null)}
                  className={`inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${focus}`}
                >
                  Try again
                </button>
              )}
            </div>
          ) : !loading && people.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">
              No one has linked their profile to your page yet. When people pick your page for their experience or education,
              they appear here.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {people.map((person) => (
                <li key={person.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <span className="flex items-center gap-1">
                      {person.username ? (
                        <Link href={`/profile/${encodeURIComponent(person.username)}`} className={`text-sm font-semibold text-slate-900 hover:underline ${focus}`}>
                          {person.fullName}
                        </Link>
                      ) : (
                        <span className="text-sm font-semibold text-slate-900">{person.fullName}</span>
                      )}
                      {person.verified ? <VerifiedTick /> : null}
                    </span>
                    <p className="text-xs text-slate-600">{personLine(person, kind)}</p>
                  </div>
                  {confirming === person.userId ? (
                    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Remove ${person.fullName}?`}>
                      <span className="text-xs text-slate-700">Remove for good? They cannot link your page again.</span>
                      <button
                        type="button"
                        disabled={busy === person.userId}
                        onClick={() => remove(person)}
                        className={`inline-flex min-h-[40px] items-center rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 ${focus}`}
                      >
                        {busy === person.userId ? 'Removing…' : 'Remove'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirming(null)}
                        className={`inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-800 ${focus}`}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirming(person.userId)}
                      className={`inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 ${focus}`}
                    >
                      Remove {person.fullName}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {loading ? <AdminPeopleSkeleton rows={people.length > 0 ? 2 : 5} more={people.length > 0} /> : null}
          {cursor && !loading ? (
            <button
              type="button"
              onClick={() => load(cursor)}
              className={`mt-3 inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${focus}`}
            >
              Show more
            </button>
          ) : null}
        </section>
      </OrgWorkspace>
    </AppShell>
  );
}

/** Rows of the linked-profiles list while it loads (or loads more): name, role line, the Remove button. */
/** `more`: under rows already shown. On the first load the (empty) list above already holds the top margin. */
function AdminPeopleSkeleton({ rows, more }: { rows: number; more: boolean }) {
  return (
    <SkeletonRegion label="Loading people…" testId="admin-people-skeleton" className={more ? 'mt-3' : undefined}>
      <ul className="divide-y divide-slate-100">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="flex items-center justify-between gap-3 py-3">
            <div className="flex-1 space-y-1.5">
              <SkeletonLine className="h-3.5 w-2/5" />
              <SkeletonLine soft className="h-3 w-3/5" />
            </div>
            <SkeletonLine className="h-10 w-32 rounded-lg" />
          </li>
        ))}
      </ul>
    </SkeletonRegion>
  );
}
