'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { fetchPagePeople, type PageKind, type PersonOnPage } from '@/features/organization/api/affiliations';
import { SkeletonAvatar, SkeletonLine, SkeletonRegion } from '@/shared/ui/Skeleton';
import { errorStatus } from '@/shared/api-client/client';
import VerifiedTick from '@/shared/ui/VerifiedTick';

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const formatNumber = (n: number) => n.toLocaleString('en-IN');

/** "Works here", "Studied here (2015–2018)", ... in plain words. */
export function personLine(person: PersonOnPage, kind: PageKind): string {
  const years =
    person.startYear || person.endYear
      ? ` · ${person.startYear ?? ''}${person.current ? '–present' : `–${person.endYear ?? ''}`}`
      : '';
  const what = person.title?.trim();
  if (person.relation === 'student') {
    const base = person.current ? 'Student' : 'Alumni';
    return `${base}${what ? ` · ${what}` : ''}${years}`;
  }
  const base = what || (kind === 'organization' ? 'Works here' : 'Staff');
  return `${base}${person.current ? '' : ' (former)'}${years}`;
}

function Avatar({ person }: { person: PersonOnPage }) {
  if (person.avatarUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img loading="lazy" decoding="async" src={person.avatarUrl} alt="" className="h-12 w-12 rounded-full object-cover" />;
  }
  const letters = person.fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-800">
      {letters}
    </span>
  );
}

/**
 * The People tab of an organisation or institution page: everyone who linked
 * their profile here, current people first, LinkedIn-style. Only public
 * profiles are listed; the counts include everyone.
 */
export default function PeopleTab({ kind, slug, name }: { kind: PageKind; slug: string; name: string }) {
  const [people, setPeople] = useState<PersonOnPage[]>([]);
  const [counts, setCounts] = useState<{ current: number; past: number } | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    (after: string | null) => {
      setLoading(true);
      setError(null);
      fetchPagePeople(kind, slug, after)
        .then((data) => {
          setCounts(data.counts);
          setPeople((current) => (after ? [...current, ...data.people] : data.people));
          setCursor(data.nextCursor);
        })
        .catch((e: unknown) =>
          setError(errorStatus(e) === 401 ? 'Sign in to see the people here.' : 'People could not be loaded. Please try again.'),
        )
        .finally(() => setLoading(false));
    },
    [kind, slug],
  );

  useEffect(() => load(null), [load]);

  const isOrg = kind === 'organization';
  const currentLabel = isOrg ? 'work here' : 'study here';
  const pastLabel = isOrg ? 'worked here' : 'alumni';

  return (
    <div className={`${card} p-5 sm:p-7`}>
      <h2 className="font-heading text-lg font-bold text-slate-900">People</h2>
      {counts ? (
        <p className="mt-1 text-sm text-slate-600">
          <span className="font-semibold tabular-nums text-slate-900">{formatNumber(counts.current)}</span> {currentLabel}
          {' · '}
          <span className="font-semibold tabular-nums text-slate-900">{formatNumber(counts.past)}</span> {pastLabel}
        </p>
      ) : !error ? (
        <div aria-hidden="true" className="mt-1 flex h-5 items-center">
          <SkeletonLine soft className="h-3.5 w-48" />
        </div>
      ) : null}
      <p className="mt-1 text-xs text-slate-500">
        People appear here when they add {name} to their profile. Private profiles and people under 18 are counted but
        not listed.
      </p>

      {error ? (
        <p role="alert" className="mt-4 text-sm text-rose-700">{error}</p>
      ) : !loading && people.length === 0 ? (
        <p className="mt-4 text-sm text-slate-600">
          No one has linked their profile to {name} yet. When people add it to their experience or education, they show up here.
        </p>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {people.map((person) => (
            <li key={person.userId} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
              <Avatar person={person} />
              <div className="min-w-0">
                <span className="flex min-w-0 items-center gap-1">
                  {person.username ? (
                    <Link href={`/profile/${encodeURIComponent(person.username)}`} className={`block truncate text-sm font-semibold text-slate-900 hover:underline ${focus}`}>
                      {person.fullName}
                    </Link>
                  ) : (
                    <span className="truncate text-sm font-semibold text-slate-900">{person.fullName}</span>
                  )}
                  {person.verified ? <VerifiedTick /> : null}
                </span>
                <p className="line-clamp-2 text-xs text-slate-600">{personLine(person, kind)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {loading ? <PeopleCardsSkeleton count={people.length > 0 ? 2 : 4} more={people.length > 0} /> : null}
      {cursor && !loading ? (
        <button
          type="button"
          onClick={() => load(cursor)}
          className={`mt-4 inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${focus}`}
        >
          Show more people
        </button>
      ) : null}
    </div>
  );
}

/** People cards while the People tab loads (or loads more), in the same two-column card shape. */
/** `more`: under cards already shown. On the first load the (empty) list above already holds the top margin. */
function PeopleCardsSkeleton({ count, more }: { count: number; more: boolean }) {
  return (
    <SkeletonRegion label="Loading people…" testId="people-skeleton" className={more ? 'mt-4' : undefined}>
      <ul className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: count }, (_, i) => (
          <li key={i} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
            <SkeletonAvatar size={48} />
            <div className="flex-1 space-y-1.5">
              <SkeletonLine className="h-3.5 w-1/2" />
              <SkeletonLine soft className="h-3 w-3/4" />
            </div>
          </li>
        ))}
      </ul>
    </SkeletonRegion>
  );
}
