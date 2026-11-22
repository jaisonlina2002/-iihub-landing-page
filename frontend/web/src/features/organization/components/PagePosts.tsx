'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { fetchPagePosts, type FeedPost } from '@/features/feed/api/feed';
import type { OrgKind } from '@/features/organization/api/orgProfile';
import { formatDate } from '@/features/organization/status';
import { postTypeLabel } from '@/features/post/types';

/**
 * The page's own posts and openings, from the real feed
 * (GET /api/feed/page/:kind/:slug). Layout from the landing-page design: a
 * "Recent posts" card and an "Open positions and challenges" list. Posting
 * goes through the shared composer (/create), so what the admin publishes is
 * a real post everyone sees, and an opening is a real post people can apply
 * to from its own page.
 */

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const primaryButton = `inline-flex min-h-[40px] items-center justify-center rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 transition-colors hover:bg-indigo-700 ${focus}`;

type Load =
  | { status: 'loading' }
  | { status: 'ready'; posts: FeedPost[]; nextCursor: string | null; loadingMore: boolean }
  | { status: 'signed-out' }
  | { status: 'failed' };

/** One page of a page's posts, with "show more" by cursor. */
function usePagePosts(kind: OrgKind, slug: string | null, openings: boolean) {
  const [state, setState] = useState<Load>({ status: 'loading' });

  const load = useCallback(
    async (cursor: string | null) => {
      if (!slug) return;
      const result = await fetchPagePosts(kind, slug, { cursor, openings, limit: 10 });
      if (result.status === 'ready') {
        setState((current) => ({
          status: 'ready',
          posts: cursor && current.status === 'ready' ? [...current.posts, ...result.page.posts] : result.page.posts,
          nextCursor: result.page.nextCursor,
          loadingMore: false,
        }));
      } else if (result.status === 'expired') {
        setState({ status: 'signed-out' });
      } else {
        setState({ status: 'failed' });
      }
    },
    [kind, slug, openings],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  const more = () => {
    if (state.status !== 'ready' || !state.nextCursor) return;
    setState({ ...state, loadingMore: true });
    void load(state.nextCursor);
  };

  return { state, more, retry: () => void load(null) };
}

function States({ state, retry, empty }: { state: Load; retry: () => void; empty: React.ReactNode }) {
  if (state.status === 'loading') return <p className="mt-3 text-sm text-slate-500">Loading…</p>;
  if (state.status === 'signed-out') {
    return (
      <p className="mt-3 text-sm text-slate-600">
        <Link href="/login" className="font-semibold text-indigo-700 underline">
          Sign in
        </Link>{' '}
        to see this page&apos;s posts.
      </p>
    );
  }
  if (state.status === 'failed') {
    return (
      <p role="alert" className="mt-3 text-sm text-rose-700">
        Posts could not be loaded.{' '}
        <button type="button" onClick={retry} className={`font-semibold underline ${focus}`}>
          Try again
        </button>
      </p>
    );
  }
  if (state.posts.length === 0) return <>{empty}</>;
  return null;
}

function MoreButton({ state, onMore }: { state: Load; onMore: () => void }) {
  if (state.status !== 'ready' || !state.nextCursor) return null;
  return (
    <button
      type="button"
      onClick={onMore}
      disabled={state.loadingMore}
      className={`mt-3 min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 ${focus}`}
    >
      {state.loadingMore ? 'Loading…' : 'Show more'}
    </button>
  );
}

/** The page's posts, newest first. Draws nothing until there is a post (as in the design). */
export function PageRecentPosts({ kind, slug, name }: { kind: OrgKind; slug: string | null; name: string }) {
  const { state, more, retry } = usePagePosts(kind, slug, false);
  if (!slug) return null;
  if (state.status === 'ready' && state.posts.length === 0) return null;

  return (
    <section className={`${card} p-5 sm:p-7`} aria-labelledby="page-posts-heading">
      <h2 id="page-posts-heading" className="font-heading text-lg font-bold text-slate-900">
        Recent posts
      </h2>
      <States state={state} retry={retry} empty={null} />
      {state.status === 'ready' && state.posts.length > 0 ? (
        <ul className="mt-2 divide-y divide-slate-100">
          {state.posts.map((post) => (
            <li key={post.id} className="py-4">
              <p className="text-sm font-semibold text-slate-900">{name}</p>
              <p className="text-xs text-slate-500">
                {postTypeLabel(post.postType)} · {formatDate(post.publishedAt)}
              </p>
              <Link href={`/post/${post.id}`} className={`mt-2 block hover:underline ${focus}`}>
                <span className="block break-words text-[15px] font-semibold text-slate-900">{post.title?.trim() || 'Untitled post'}</span>
                {post.excerpt ? (
                  <span className="mt-1 line-clamp-3 block whitespace-pre-line break-words text-[15px] leading-7 text-slate-700">{post.excerpt}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <MoreButton state={state} onMore={more} />
    </section>
  );
}

/** Jobs, internships, gigs and challenges this page has published - real posts people apply to. */
export function PageOpenings({ kind, slug, manage }: { kind: OrgKind; slug: string | null; manage: boolean }) {
  const { state, more, retry } = usePagePosts(kind, slug, true);

  const postButton = manage ? (
    <Link href="/create" className={primaryButton}>
      Post an opening
    </Link>
  ) : null;

  const empty = (
    <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center">
      <p className="text-sm font-bold text-slate-900">No openings yet</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
        {manage
          ? 'Internships, jobs and challenges you post will appear here, and people can apply to them.'
          : 'This organisation has not posted any openings or challenges yet.'}
      </p>
      {postButton ? <div className="mt-4">{postButton}</div> : null}
    </div>
  );

  return (
    <section className={`${card} p-5 sm:p-7`} aria-labelledby="openings-heading">
      <div className="flex items-center justify-between gap-3">
        <h2 id="openings-heading" className="font-heading text-lg font-bold text-slate-900">
          Open positions and challenges
        </h2>
        {/* The empty state carries its own button; otherwise it sits by the heading. */}
        {!slug || (state.status === 'ready' && state.posts.length === 0) ? null : postButton}
      </div>
      {!slug ? empty : <States state={state} retry={retry} empty={empty} />}
      {state.status === 'ready' && state.posts.length > 0 ? (
        <ul className="mt-2 divide-y divide-slate-100">
          {state.posts.map((post) => (
            <li key={post.id} className="flex items-start justify-between gap-3 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                    {postTypeLabel(post.postType)}
                  </span>
                  <h3 className="break-words text-sm font-bold text-slate-900">{post.title?.trim() || 'Untitled opening'}</h3>
                </div>
                <p className="mt-1 text-xs text-slate-500">Posted {formatDate(post.publishedAt)}</p>
                {post.excerpt ? (
                  <p className="mt-2 line-clamp-3 whitespace-pre-line break-words text-sm leading-6 text-slate-700">{post.excerpt}</p>
                ) : null}
              </div>
              <Link href={`/post/${post.id}`} className={`shrink-0 text-sm font-semibold text-indigo-700 hover:underline ${focus}`}>
                {manage ? 'View' : 'View and apply'}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <MoreButton state={state} onMore={more} />
    </section>
  );
}
