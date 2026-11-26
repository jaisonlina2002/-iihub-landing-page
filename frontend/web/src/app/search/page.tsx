'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BadgeCheck, Search as SearchIcon, SearchX } from 'lucide-react';

import AppShell from '@/shared/layout/AppShell';
import ConnectButton from '@/features/relationship/components/ConnectButton';
import UserLink from '@/features/profile/components/UserLink';
import { SuggestionPanel, useSearchSuggestions } from '@/features/search/components/SearchSuggestions';
import { searchHref } from '@/features/search/components/SiteSearch';
import { getErrorMessage } from '@/shared/api-client/client';
import { pageHref, pageInitials } from '@/features/organization/api/pages';
import {
  SEARCH_MIN_CHARS,
  searchKind,
  type OrgHit,
  type PeopleFilters,
  type PersonHit,
  type PostHit,
  type SearchKind,
} from '@/features/profile/api/people';
import { personaMeta } from '@/features/profile/persona';
import { postTypeLabel } from '@/features/post/types';
import { formatDate } from '@/shared/utils/preferences';
import { initialsOf } from '@/shared/utils/text';
import { ListSkeleton, SearchResultsSkeleton, SearchRouteSkeleton } from '@/shared/layout/PageSkeletons';
import VerifiedTick from '@/shared/ui/VerifiedTick';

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

const CARD = 'rounded-xl border border-line bg-white';
const FIELD =
  'h-10 w-full rounded-lg border border-line-strong bg-white px-3 text-sm text-ink placeholder:text-muted/60 focus-visible:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary/30';
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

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
    <li className="flex flex-wrap items-start gap-3 px-4 py-4 sm:px-5">
      <Link href={`/profile/${encodeURIComponent(person.username)}`} className={`group flex min-w-0 flex-1 items-start gap-3 rounded-lg ${FOCUS}`}>
        {person.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={person.avatarUrl} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover" />
        ) : (
          <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-semibold text-primary">
            {initialsOf(person.fullName)}
          </span>
        )}
        <span className="min-w-0 pt-0.5">
          <span className="flex items-center gap-1">
            <span className="break-words text-[15px] font-semibold text-ink group-hover:underline">{person.fullName}</span>
            {person.verified ? <VerifiedTick /> : null}
          </span>
          {person.personas.length > 0 ? (
            <span className="block text-[13px] text-ink">{person.personas.map((role) => personaMeta(role).label).join(' · ')}</span>
          ) : null}
          {person.headline ? <span className="block break-words text-[13px] text-muted">{person.headline}</span> : null}
          <span className="block break-words text-[13px] text-muted">
            {[`@${person.username}`, person.location].filter(Boolean).join(' · ')}
          </span>
        </span>
      </Link>
      <div className="pt-1">
        <ConnectButton userId={person.id} name={person.fullName} size="sm" />
      </div>
    </li>
  );
}

function PostRow({ post }: { post: PostHit }) {
  const date = formatDate(post.publishedAt);
  return (
    <li className="relative">
        <Link href={`/post/${post.id}`} className={`group block px-4 py-4 after:absolute after:inset-0 hover:bg-surface-muted sm:px-5 ${FOCUS}`}>
        <p className="text-[15px] font-semibold text-ink group-hover:underline">{post.title ?? 'Untitled post'}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted">
          <span className="font-medium text-primary">{postTypeLabel(post.postType)}</span>
          <span aria-hidden="true">·</span>
          <UserLink username={post.author.username} className="relative z-10 hover:underline">
              {post.author.displayName}
            </UserLink>
          {date ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{date}</span>
            </>
          ) : null}
        </p>
        {post.excerpt ? <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-ink">{post.excerpt}</p> : null}
      </Link>
    </li>
  );
}

function OrgRow({ org }: { org: OrgHit }) {
  return (
    <li>
      <Link href={pageHref(org)} className={`group flex items-center gap-3 px-4 py-4 hover:bg-surface-muted sm:px-5 ${FOCUS}`}>
        {org.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={org.logoUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-line-soft object-cover" />
        ) : (
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-brand-navy text-sm font-semibold text-white">
            {pageInitials(org.name)}
          </span>
        )}
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-semibold text-ink group-hover:underline">{org.name}</span>
            {org.verified ? <BadgeCheck className="h-4 w-4 shrink-0 text-brand-green" aria-label="Verified" /> : null}
          </span>
          <span className="block truncate text-[13px] text-muted">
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
        <h1 className="sr-only">Search</h1>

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
          <SearchIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-muted" aria-hidden="true" />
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
            className={`${FIELD} h-11 rounded-full pl-10 text-base sm:text-sm`}
          />
          {showPanel ? (
            <div className="absolute left-0 right-0 top-full z-30 mt-2">
              <SuggestionPanel id="search-page-suggestions" options={options} activeKey={active} query={draft} onPick={() => setOpen(false)} />
            </div>
          ) : null}
        </form>

        <div role="tablist" aria-label="What to search" className="no-scrollbar mt-4 flex gap-2 overflow-x-auto">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={kind === id}
              onClick={() => go(id)}
              className={`min-h-[34px] shrink-0 cursor-pointer rounded-full px-4 text-sm font-semibold transition-colors ${FOCUS} ${
                kind === id
                  ? 'bg-primary text-white'
                  : 'border border-line-strong bg-white text-ink hover:border-primary/40 hover:bg-surface-muted'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {kind === 'people' && !tooShort ? (
          <form
            aria-label="Filter people"
            className="mt-3 grid grid-cols-[minmax(0,1fr)] items-end gap-2 rounded-xl border border-line bg-white p-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto]"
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
              <label key={key} className="text-xs font-medium text-muted">
                {label}
                <input
                  value={filters[key] ?? ''}
                  onChange={(event) => setFilters((prev) => ({ ...prev, [key]: event.target.value }))}
                  maxLength={80}
                  className={`${FIELD} mt-1 font-normal`}
                />
              </label>
            ))}
            <div className="flex gap-2">
              <button
                type="submit"
                className={`min-h-[40px] cursor-pointer whitespace-nowrap rounded-full bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary-hover ${FOCUS}`}
              >
                Apply filters
              </button>
              {Object.values(applied).some(Boolean) ? (
                <button
                  type="button"
                  onClick={() => {
                    setFilters({});
                    setApplied({});
                  }}
                  className={`min-h-[40px] cursor-pointer rounded-full px-3 text-[13px] font-semibold text-muted hover:bg-surface-muted ${FOCUS}`}
                >
                  Clear
                </button>
              ) : null}
            </div>
          </form>
        ) : null}

        <div className="mt-4" role="tabpanel">
          {tooShort ? (
            <div className={`${CARD} px-6 py-10 text-center`}>
              <SearchIcon className="mx-auto h-6 w-6 text-muted/60" aria-hidden="true" />
              <p className="mt-2.5 text-sm text-muted">Type at least {SEARCH_MIN_CHARS} characters to search.</p>
            </div>
          ) : (
            <>
              {list.error ? (
                <p role="alert" className="rounded-lg border border-danger/30 bg-white px-4 py-3 text-sm text-danger">
                  {list.error}
                </p>
              ) : null}
              {list.done && !list.error && list.items.length === 0 && !list.loading ? (
                <div className={`${CARD} px-6 py-10 text-center text-sm text-muted`}>
                  <SearchX className="mx-auto mb-2.5 h-6 w-6 text-muted/60" aria-hidden="true" />
                  <p className="font-semibold text-ink">
                    No {kind === 'people' ? 'people' : kind === 'posts' ? 'posts' : 'organisations'} found for &ldquo;{query}&rdquo;.
                  </p>
                  <p className="mt-1 text-[13px] text-muted">Try different keywords.</p>
                </div>
              ) : null}
              {list.items.length > 0 ? (
                <ul className={`${CARD} divide-y divide-line-soft`} aria-label={kind === 'people' ? 'People' : kind === 'posts' ? 'Posts' : 'Organisations'}>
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
                    <ListSkeleton label="Loading more results…" rows={2} avatar={kind === 'people' ? 48 : 44} square={kind === 'orgs'} rowClassName="px-4 py-3.5 sm:px-5" listClassName={`${CARD} divide-y divide-line-soft`} />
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
                    className={`min-h-[36px] cursor-pointer rounded-full border border-line-strong bg-white px-5 text-[13px] font-semibold text-ink hover:border-primary/40 hover:bg-surface-muted ${FOCUS}`}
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
