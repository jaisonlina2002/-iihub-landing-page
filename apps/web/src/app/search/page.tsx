'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, FileText, Search as SearchIcon } from 'lucide-react';

import AppShell from '@/components/app/AppShell';
import { searchHref } from '@/components/app/SiteSearch';
import { apiClient } from '@/lib/api/client';
import { feedTags, fetchPublishedFeed, type FeedPost } from '@/lib/api/feed';
import { pageHref, pageInitials, parsePageList, type PageListItem } from '@/lib/api/pages';
import { postTypeLabel } from '@/lib/posts/types';
import { formatDate } from '@/lib/preferences';

/**
 * Search (the bar's field and icon both land here).
 *
 * The master plan gives search its own service — Phase 4 (S8–S9): OpenSearch
 * `feed_index` and `talent_index`, served as `GET /api/v1/search/feed` (see
 * docs/plans/IIHUB_Development_Project_Plan.md §7, §11). Until that exists this
 * page reads what the API already serves — the newest published posts and the
 * newest approved pages — and filters it in the browser, and says so at the foot
 * of the page instead of pretending the whole platform was searched. When the
 * Search-Service lands, this page keeps its shape and swaps the source.
 */

/** What the service returns in one ask, and the most this screen will hold. */
const POST_LIMIT = 50;
const PAGE_LIMIT = 50;

interface Results {
  posts: FeedPost[] | null;
  /** null when the page list could not be read, so "none" is never invented. */
  pages: PageListItem[] | null;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'expired' }
  | { status: 'failed'; message: string };

const CARD = 'rounded-2xl border border-[#c3ceec] bg-white shadow-[0_1px_3px_rgba(30,27,75,0.08)]';

/** The words of a query, with a leading "#" ignored so a tag is searchable as typed. */
function queryWords(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/#/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** Every word must appear somewhere in the text, in any order. */
function matches(text: string, words: string[]): boolean {
  const haystack = text.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

function postText(post: FeedPost): string {
  return [
    post.title ?? '',
    post.excerpt ?? '',
    post.author.displayName,
    ...feedTags(post),
    ...Object.values(post.details),
  ].join(' ');
}

function pageText(page: PageListItem): string {
  return [page.name, page.city ?? '', page.type, page.kind === 'institution' ? 'institute college' : 'organisation company'].join(' ');
}

/** Reads the approved pages; null means the list could not be read (not "there are none"). */
async function loadPages(): Promise<PageListItem[] | null> {
  try {
    const { data } = await apiClient.get(`/api/pages?limit=${PAGE_LIMIT}`);
    return parsePageList(data);
  } catch {
    return null;
  }
}

function PostResult({ post }: { post: FeedPost }) {
  const tags = feedTags(post).slice(0, 4);
  const title = post.title?.trim() || post.excerpt?.trim() || 'Untitled post';
  const date = formatDate(post.publishedAt);
  return (
    <li>
      <Link
        href={`/post/${post.id}`}
        className="block rounded-xl border border-[#e2e8f0] p-4 transition-colors hover:border-[#4f46e5] hover:bg-[#f8faff] focus-visible:border-[#4f46e5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
      >
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#565e74]">
          <span className="rounded-full bg-[#eff4ff] px-2 py-0.5 font-semibold text-[#3525cd]">{postTypeLabel(post.postType)}</span>
          <span>{post.author.displayName}</span>
          {date ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{date}</span>
            </>
          ) : null}
        </p>
        <p className="mt-1.5 font-semibold text-[#0b1c30]">{title}</p>
        {post.title && post.excerpt ? (
          <p className="mt-1 line-clamp-2 text-sm leading-6 text-[#464555]">{post.excerpt}</p>
        ) : null}
        {tags.length > 0 ? (
          <p className="mt-2 flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <span key={tag} className="rounded-full bg-[#f1f4f9] px-2 py-0.5 text-xs font-medium text-[#565e74]">
                #{tag}
              </span>
            ))}
          </p>
        ) : null}
      </Link>
    </li>
  );
}

function PageResult({ page }: { page: PageListItem }) {
  const detail = [page.city, page.type, page.kind === 'institution' ? 'Institute' : 'Organisation'].filter(Boolean).join(' · ');
  return (
    <li>
      <Link
        href={pageHref(page)}
        className="flex items-center gap-3 rounded-xl border border-[#e2e8f0] p-4 transition-colors hover:border-[#4f46e5] hover:bg-[#f8faff] focus-visible:border-[#4f46e5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
      >
        {page.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={page.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
        ) : (
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-sm font-bold text-white">
            {pageInitials(page.name)}
          </span>
        )}
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-semibold text-[#0b1c30]">{page.name}</span>
            {page.verified ? <span className="shrink-0 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold text-[#128807]">Verified</span> : null}
          </span>
          <span className="mt-0.5 block truncate text-xs text-[#565e74]">{detail}</span>
        </span>
      </Link>
    </li>
  );
}

function SearchView() {
  const router = useRouter();
  const params = useSearchParams();
  const query = (params.get('q') ?? '').trim();
  const [draft, setDraft] = useState(query);
  const [results, setResults] = useState<Results>({ posts: null, pages: null });
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  // The address bar is the source of truth for the query (the bar's field and
  // this page's field both navigate here), so the input follows it.
  useEffect(() => setDraft(query), [query]);

  const load = useCallback(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    void Promise.all([fetchPublishedFeed(POST_LIMIT, 0), loadPages()]).then(([feed, pages]) => {
      if (cancelled) return;
      if (feed.status !== 'ready') {
        setResults({ posts: null, pages: null });
        setState(
          feed.status === 'expired'
            ? { status: 'expired' }
            : {
                status: 'failed',
                message:
                  feed.status === 'unreachable' || feed.status === 'error'
                    ? feed.message
                    : 'Search could not read the posts in a shape this screen understands.',
              },
        );
        return;
      }
      setResults({ posts: feed.page.posts, pages });
      setState({ status: 'ready' });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => load(), [load]);

  const words = useMemo(() => queryWords(query), [query]);

  const foundPosts = useMemo(
    () => (results.posts === null ? [] : words.length === 0 ? [] : results.posts.filter((post) => matches(postText(post), words))),
    [results.posts, words],
  );
  const foundPages = useMemo(
    () => (results.pages === null ? [] : words.length === 0 ? [] : results.pages.filter((page) => matches(pageText(page), words))),
    [results.pages, words],
  );

  const total = foundPosts.length + foundPages.length;
  const searchedPosts = results.posts?.length ?? 0;
  const searchedPages = results.pages?.length ?? 0;

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <h1 className="text-2xl font-bold text-[#0b1c30]">Search</h1>
        <p className="mt-1 text-sm text-[#565e74]">Find posts, people, institutes and organisations.</p>

        <form
          role="search"
          aria-label="Search posts and pages"
          className="mt-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            router.push(searchHref(draft));
          }}
        >
          <div className="relative flex-1">
            <SearchIcon
              className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#777587]"
              strokeWidth={2}
              aria-hidden="true"
            />
            <input
              type="search"
              name="q"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Search posts, people, colleges…"
              aria-label="Search posts, people and colleges"
              autoComplete="off"
              className="h-12 w-full rounded-xl border border-[#c3ceec] bg-white pl-11 pr-4 text-sm text-[#0b1c30] shadow-sm transition-colors placeholder:text-[#777587] focus:border-[#4f46e5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-12 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#4f46e5] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#4338CA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
          >
            <SearchIcon className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            Search
          </button>
        </form>

        <div className="mt-6">
          {state.status === 'loading' ? (
            <div role="status" aria-busy="true" className={`${CARD} p-6`}>
              <p className="sr-only">Searching…</p>
              <div className="space-y-3" aria-hidden="true">
                <div className="h-4 w-1/3 animate-pulse rounded bg-[#e5eeff]" />
                <div className="h-16 animate-pulse rounded-xl bg-[#eff4ff]" />
                <div className="h-16 animate-pulse rounded-xl bg-[#eff4ff]" />
              </div>
            </div>
          ) : state.status === 'expired' ? (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <p className="font-bold">Your session has ended.</p>
              <Link href="/login" className="mt-1 inline-block font-semibold underline">
                Log in again
              </Link>
            </div>
          ) : state.status === 'failed' ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              <p className="font-bold">{state.message || 'Search could not load the posts.'}</p>
              <button type="button" onClick={load} className="mt-1 min-h-[36px] cursor-pointer font-semibold underline">
                Try again
              </button>
            </div>
          ) : words.length === 0 ? (
            <div className={`${CARD} px-6 py-10 text-center`}>
              <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#eff4ff] text-[#3525cd]">
                <SearchIcon className="h-6 w-6" strokeWidth={1.8} />
              </span>
              <p className="mt-3 font-semibold text-[#0b1c30]">What are you looking for?</p>
              <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-[#565e74]">
                Type a word from a post title or body, a tag, a person&apos;s name, or a college or organisation.
              </p>
            </div>
          ) : total === 0 ? (
            <div className={`${CARD} px-6 py-10 text-center`} role="status">
              <p className="font-semibold text-[#0b1c30]">No matches for “{query}”</p>
              <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-[#565e74]">
                Try a shorter word or a different spelling. Only posts and pages that are public can be found.
              </p>
              <Link
                href="/feed"
                className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#eff4ff] px-4 text-sm font-semibold text-[#3525cd] transition-colors hover:bg-[#e5eeff]"
              >
                Back to the feed
              </Link>
            </div>
          ) : (
            <div className="space-y-6">
              <p className="text-xs font-medium text-[#565e74]" aria-live="polite">
                {total} {total === 1 ? 'result' : 'results'} for “{query}”
              </p>

              {foundPosts.length > 0 ? (
                <section aria-labelledby="search-posts-heading">
                  <h2 id="search-posts-heading" className="flex items-center gap-2 text-sm font-bold text-[#0b1c30]">
                    <FileText className="h-4 w-4 text-[#3525cd]" strokeWidth={2} aria-hidden="true" />
                    Posts
                    <span className="font-medium text-[#565e74]">({foundPosts.length})</span>
                  </h2>
                  <ul className="mt-2 space-y-2">
                    {foundPosts.map((post) => (
                      <PostResult key={post.id} post={post} />
                    ))}
                  </ul>
                </section>
              ) : null}

              {foundPages.length > 0 ? (
                <section aria-labelledby="search-pages-heading">
                  <h2 id="search-pages-heading" className="flex items-center gap-2 text-sm font-bold text-[#0b1c30]">
                    <Building2 className="h-4 w-4 text-[#128807]" strokeWidth={2} aria-hidden="true" />
                    Institutes &amp; organisations
                    <span className="font-medium text-[#565e74]">({foundPages.length})</span>
                  </h2>
                  <ul className="mt-2 space-y-2">
                    {foundPages.map((page) => (
                      <PageResult key={`${page.kind}:${page.slug}`} page={page} />
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          )}
        </div>

        <p className="mt-8 text-xs leading-5 text-[#777587]">
          {state.status === 'ready'
            ? `Searching the ${searchedPosts} most recent published ${searchedPosts === 1 ? 'post' : 'posts'} and ${searchedPages} ${
                searchedPages === 1 ? 'page' : 'pages'
              }. Search across everything on I2HUB is coming soon.`
            : 'Search across everything on I2HUB is coming soon.'}
        </p>
      </div>
    </AppShell>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div role="status" aria-busy="true" className="flex min-h-screen items-center justify-center bg-[#F1F4F9]">
          <span className="sr-only">Loading…</span>
          <span aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#c3ceec] border-t-[#4f46e5]" />
        </div>
      }
    >
      <SearchView />
    </Suspense>
  );
}
