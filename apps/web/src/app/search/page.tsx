'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Building2, Search as SearchIcon } from 'lucide-react';

import AppShell from '@/components/app/AppShell';
import ConnectButton from '@/components/app/ConnectButton';
import { SuggestionPanel, useSearchSuggestions } from '@/components/app/SearchSuggestions';
import { searchHref } from '@/components/app/SiteSearch';
import { getErrorMessage } from '@/lib/api/client';
import { pageHref, pageInitials } from '@/lib/api/pages';
import {
  SEARCH_MIN_CHARS,
  searchKind,
  type OrgHit,
  type PeopleFilters,
  type PersonHit,
  type PostHit,
  type SearchKind,
} from '@/lib/api/people';
import { personaMeta } from '@/lib/profile/persona';
import { postTypeLabel } from '@/lib/posts/types';
import { formatDate } from '@/lib/preferences';
import { initialsOf } from '@/lib/text';
import { ListSkeleton, SearchResultsSkeleton, SearchRouteSkeleton } from '@/components/app/PageSkeletons';

/**
 * Search, served by the identity service (GET /api/search): people, posts and
 * organisations, one tab each, with a cursor for "Show more" and school /
 * organisation / city filters on people. The server decides who can be found
 * (people with a public profile, never someone in a block with you).
 */

const TABS: ReadonlyArray<readonly [SearchKind, string]> = [
  ['people', 'People'],
  ['posts', 'Posts'],
  ['orgs', 'Organisations'],
];

const CARD = 'rounded-2xl border border-[#c3ceec] bg-white shadow-[0_1px_3px_rgba(30,27,75,0.08)]';
const FIELD =
  'h-10 w-full rounded-xl border border-[#c3ceec] bg-white px-3 text-sm text-[#0b1c30] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3525cd]';

type Hit = PersonHit | PostHit | OrgHit;

interface ListState {
  items: Hit[];
  next: string | null;
  loading: boolean;
  error: string | null;
  done: boolean;
}
const EMPTY: ListState = { items: [], next: null, loading: false, error: null, done: false };

function PersonRow({ person }: { person: PersonHit }) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
      <Link href={`/profile/${encodeURIComponent(person.username)}`} className="flex min-w-0 flex-1 items-center gap-3">
        {person.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={person.avatarUrl} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
        ) : (
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#eef2ff] text-sm font-bold text-[#3525cd]">
            {initialsOf(person.fullName)}
          </span>
        )}
        <span className="min-w-0">
          <span className="block break-words text-sm font-bold text-[#0b1c30] hover:underline">{person.fullName}</span>
          <span className="block break-words text-xs text-slate-500">
            {[`@${person.username}`, person.location].filter(Boolean).join(' · ')}
          </span>
          {person.personas.length > 0 ? (
            <span className="mt-0.5 block text-xs text-slate-600">{person.personas.map((role) => personaMeta(role).label).join(' · ')}</span>
          ) : null}
        </span>
      </Link>
      <ConnectButton userId={person.id} name={person.fullName} />
    </li>
  );
}

function PostRow({ post }: { post: PostHit }) {
  const date = formatDate(post.publishedAt);
  return (
    <li>
      <Link href={`/post/${post.id}`} className="block px-4 py-3.5 hover:bg-[#f8faff] sm:px-5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#565e74]">
          <span className="rounded-full bg-[#eff4ff] px-2 py-0.5 font-semibold text-[#3525cd]">{postTypeLabel(post.postType)}</span>
          <span>{post.author.displayName}</span>
          {date ? <span>· {date}</span> : null}
        </p>
        <p className="mt-1.5 font-semibold text-[#0b1c30]">{post.title ?? 'Untitled post'}</p>
        {post.excerpt ? <p className="mt-1 line-clamp-2 text-sm leading-6 text-[#464555]">{post.excerpt}</p> : null}
      </Link>
    </li>
  );
}

function OrgRow({ org }: { org: OrgHit }) {
  return (
    <li>
      <Link href={pageHref(org)} className="flex items-center gap-3 px-4 py-3.5 hover:bg-[#f8faff] sm:px-5">
        {org.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={org.logoUrl} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
        ) : (
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-sm font-bold text-white">
            {pageInitials(org.name)}
          </span>
        )}
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-semibold text-[#0b1c30]">{org.name}</span>
            {org.verified ? <span className="shrink-0 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold text-[#128807]">Verified</span> : null}
          </span>
          <span className="mt-0.5 block truncate text-xs text-[#565e74]">
            {[org.kind === 'institution' ? 'Institution' : 'Organisation', org.city].filter(Boolean).join(' · ')}
          </span>
        </span>
      </Link>
    </li>
  );
}

function SearchView() {
  const router = useRouter();
  const params = useSearchParams();
  const query = (params.get('q') ?? '').trim();
  const kindParam = params.get('kind');
  const kind: SearchKind = kindParam === 'posts' || kindParam === 'orgs' ? kindParam : 'people';

  const [draft, setDraft] = useState(query);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [filters, setFilters] = useState<PeopleFilters>({});
  const [applied, setApplied] = useState<PeopleFilters>({});
  const [list, setList] = useState<ListState>(EMPTY);
  const requestId = useRef(0);
  const { options } = useSearchSuggestions(draft);
  const showPanel = open && options.length > 0 && draft.trim() !== query;

  useEffect(() => setDraft(query), [query]);

  const go = (nextKind: SearchKind) => {
    const url = new URL(searchHref(query), 'http://x');
    if (nextKind !== 'people') url.searchParams.set('kind', nextKind);
    router.push(`${url.pathname}${url.search}`);
  };

  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const id = ++requestId.current;
      setList((prev) => ({ ...(cursor ? prev : EMPTY), loading: true, error: null }));
      try {
        const page = await searchKind(kind, query, { cursor, filters: kind === 'people' ? applied : undefined });
        if (id !== requestId.current) return;
        setList((prev) => ({
          items: cursor ? [...prev.items, ...(page.items as Hit[])] : (page.items as Hit[]),
          next: page.nextCursor,
          loading: false,
          error: null,
          done: true,
        }));
      } catch (error) {
        if (id !== requestId.current) return;
        setList((prev) => ({ ...prev, loading: false, error: getErrorMessage(error), done: true }));
      }
    },
    [kind, query, applied],
  );

  useEffect(() => {
    if (query.length < SEARCH_MIN_CHARS) {
      requestId.current++;
      setList(EMPTY);
      return;
    }
    void fetchPage(null);
  }, [fetchPage, query]);

  const tooShort = query.length < SEARCH_MIN_CHARS;

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl px-3 py-5 sm:px-6 sm:py-8">
        <h1 className="font-heading text-2xl font-bold text-[#0b1c30]">Search</h1>

        <form
          role="search"
          aria-label="Search I2HUB"
          className="relative mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            setOpen(false);
            const chosen = options.find((option) => option.key === active);
            router.push(chosen ? chosen.href : searchHref(draft));
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
          }}
        >
          <SearchIcon className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            name="q"
            value={draft}
            autoFocus={!query}
            onChange={(event) => {
              setDraft(event.target.value);
              setOpen(true);
              setActive(null);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setOpen(false);
              if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && options.length > 0) {
                event.preventDefault();
                const index = options.findIndex((option) => option.key === active);
                const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
                setActive(next < 0 ? null : options[next % options.length]!.key);
              }
            }}
            role="combobox"
            aria-expanded={showPanel}
            aria-controls="search-page-suggestions"
            aria-autocomplete="list"
            placeholder="Search people, posts, colleges and companies"
            aria-label="Search people, posts and organisations"
            autoComplete="off"
            className={`${FIELD} pl-9 text-base sm:text-sm`}
          />
          {showPanel ? (
            <div className="absolute left-0 right-0 top-full z-30 mt-2">
              <SuggestionPanel id="search-page-suggestions" options={options} activeKey={active} query={draft} onPick={() => setOpen(false)} />
            </div>
          ) : null}
        </form>

        <div role="tablist" aria-label="What to search" className="mt-4 flex gap-1 overflow-x-auto border-b border-[#c3ceec]">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={kind === id}
              onClick={() => go(id)}
              className={`shrink-0 cursor-pointer border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                kind === id ? 'border-[#3525cd] text-[#3525cd]' : 'border-transparent text-slate-600 hover:text-[#1E1B4B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {kind === 'people' && !tooShort ? (
          <form
            aria-label="Filter people"
            className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-3"
            onSubmit={(event) => {
              event.preventDefault();
              setApplied(filters);
            }}
          >
            {(
              [
                ['school', 'College or school'],
                ['org', 'Works at'],
                ['city', 'City'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="text-xs font-semibold text-slate-600">
                {label}
                <input
                  value={filters[key] ?? ''}
                  onChange={(event) => setFilters((prev) => ({ ...prev, [key]: event.target.value }))}
                  maxLength={80}
                  className={`${FIELD} mt-1 font-normal`}
                />
              </label>
            ))}
            <div className="sm:col-span-3">
              <button
                type="submit"
                className="min-h-[36px] cursor-pointer rounded-full bg-[#3525cd] px-4 text-[13px] font-semibold text-white hover:bg-[#2b1ea8]"
              >
                Apply filters
              </button>
            </div>
          </form>
        ) : null}

        <div className="mt-4" role="tabpanel">
          {tooShort ? (
            <div className={`${CARD} p-8 text-center`}>
              <Building2 className="mx-auto h-8 w-8 text-[#3525cd]" aria-hidden="true" />
              <p className="mt-3 text-sm text-slate-600">Type at least {SEARCH_MIN_CHARS} characters to search people, posts, colleges and companies.</p>
            </div>
          ) : (
            <>
              {list.error ? (
                <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
                  {list.error}
                </p>
              ) : null}
              {list.done && !list.error && list.items.length === 0 && !list.loading ? (
                <div className={`${CARD} p-8 text-center text-sm text-slate-600`}>
                  <p>
                    No {kind === 'people' ? 'people' : kind === 'posts' ? 'posts' : 'organisations'} found for &ldquo;{query}&rdquo;.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Check the spelling, or try fewer words.</p>
                </div>
              ) : null}
              {list.items.length > 0 ? (
                <ul className={`${CARD} divide-y divide-[#e3e9f8]`}>
                  {list.items.map((item) =>
                    kind === 'people' ? (
                      <PersonRow key={item.id} person={item as PersonHit} />
                    ) : kind === 'posts' ? (
                      <PostRow key={item.id} post={item as PostHit} />
                    ) : (
                      <OrgRow key={item.id} org={item as OrgHit} />
                    ),
                  )}
                </ul>
              ) : null}
              {list.loading ? (
                list.items.length > 0 ? (
                  <div className="mt-3">
                    <ListSkeleton label="Loading more results…" rows={2} avatar={kind === 'people' ? 48 : 44} square={kind === 'orgs'} rowClassName="px-4 py-3.5 sm:px-5" listClassName={`${CARD} divide-y divide-[#e3e9f8]`} />
                  </div>
                ) : (
                  <SearchResultsSkeleton kind={kind} />
                )
              ) : null}
              {list.next && !list.loading ? (
                <div className="mt-3 text-center">
                  <button
                    type="button"
                    onClick={() => void fetchPage(list.next)}
                    className="min-h-[36px] cursor-pointer rounded-full border border-[#c3ceec] bg-white px-5 text-[13px] font-semibold text-[#2b3a55] hover:bg-[#f4f7ff]"
                  >
                    Show more
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<SearchRouteSkeleton />}>
      <SearchView />
    </Suspense>
  );
}
