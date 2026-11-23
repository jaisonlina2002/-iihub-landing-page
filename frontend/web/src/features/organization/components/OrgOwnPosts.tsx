'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';

import PostCard from '@/features/post/components/PostCard';
import type { PostStats } from '@/features/feed/api/engagement';
import { getPostInsights, type OrgPostInsight } from '@/features/organization/api/orgProfile';
import { useMyFeed } from '@/features/feed/useMyFeed';

const card = 'rounded-2xl border border-[#c3ceec] bg-white shadow-[0_1px_3px_rgba(30,27,75,0.08)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]';

/** The most ids one insights request carries (the API's cap). */
const INSIGHTS_BATCH = 50;

const formatNumber = (n: number) => n.toLocaleString('en-IN');

/** Opening-type posts take applications; the row says so even at zero. */
const OPENINGS = new Set(['internship_opening', 'job_opening', 'freelance_gig']);

/**
 * Under each of the organisation's own posts: how it is doing. Interactions
 * always; applicants for openings (or whenever anyone applied), with a way
 * to the applications page.
 */
export function PostInsightsRow({ postType, insight }: { postType: string; insight: OrgPostInsight | undefined }) {
  if (!insight) return null;
  const showApplicants = OPENINGS.has(postType) || insight.applications > 0;
  return (
    <div
      className="-mt-3 flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border border-t-0 border-[#c3ceec] bg-[#f8faff] px-5 py-2.5 text-xs text-[#464555]"
      data-testid="post-insights"
    >
      <span>
        <span className="font-semibold text-[#0b1c30]">Insights</span>
        {' · '}
        {formatNumber(insight.likes)} likes · {formatNumber(insight.comments)} reviews · {formatNumber(insight.reshares)} reshares
        {showApplicants ? (
          <>
            {' · '}
            <span className="font-semibold text-[#0b1c30]">
              {formatNumber(insight.applications)} {insight.applications === 1 ? 'applicant' : 'applicants'}
            </span>
          </>
        ) : null}
      </span>
      {insight.applications > 0 ? (
        <Link href="/org/applications" className={`font-semibold text-[#3525cd] hover:underline ${focus}`}>
          Review applicants
        </Link>
      ) : null}
    </div>
  );
}

function FeedSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" data-testid="org-feed-loading">
      <p className="sr-only">Loading the feed…</p>
      {[0, 1].map((n) => (
        <div key={n} aria-hidden="true" className="animate-pulse rounded-2xl border border-[#c3ceec] bg-white p-6 shadow-card">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-full bg-[#e5eeff]" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-2/5 rounded bg-[#e5eeff]" />
              <div className="h-3 w-3/5 rounded bg-[#eff4ff]" />
            </div>
          </div>
          <div className="mt-5 h-6 w-4/5 rounded bg-[#e5eeff]" />
        </div>
      ))}
    </div>
  );
}

/**
 * "Our posts" on the home feed, for organisation and institution sessions:
 * only this account's published posts (`GET /api/feed?account=mine`, resolved
 * from the session on the server), newest first, keyset-paged with no total.
 * It owns its hook, so individuals - who never see this tab - never fetch it.
 * Posts read in place, like the home feed: no popup.
 */
export default function OrgOwnPosts({
  fresh = {},
}: {
  /** Counts changed elsewhere on the page, shown on the matching card. */
  fresh?: Record<string, PostStats>;
} = {}) {
  const own = useMyFeed();
  const [insights, setInsights] = useState<Record<string, OrgPostInsight>>({});
  const asked = useRef<Set<string>>(new Set());

  // Insights for every loaded post, asked once per post, in batches the API accepts.
  useEffect(() => {
    const ids = (own.posts ?? []).map((p) => p.id).filter((id) => !asked.current.has(id));
    if (ids.length === 0) return;
    ids.forEach((id) => asked.current.add(id));
    for (let i = 0; i < ids.length; i += INSIGHTS_BATCH) {
      getPostInsights(ids.slice(i, i + INSIGHTS_BATCH))
        .then((data) => setInsights((current) => ({ ...current, ...data.insights })))
        .catch(() => {
          // Insights are extra: the posts still show. Forget the ids so a later render can retry.
          ids.slice(i, i + INSIGHTS_BATCH).forEach((id) => asked.current.delete(id));
        });
    }
  }, [own.posts]);

  if (own.status === 'expired') {
    return (
      <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        <p className="font-bold">Your session has ended.</p>
        <Link href="/org/login" className="mt-1 inline-block font-semibold underline">
          Sign in again
        </Link>
      </div>
    );
  }
  if (own.status === 'unknown') {
    return (
      <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        <p className="font-bold">The feed came back in a shape this screen does not understand.</p>
        <button type="button" onClick={own.retry} className={`mt-1 min-h-[36px] cursor-pointer font-semibold underline ${focus}`}>
          Try again
        </button>
      </div>
    );
  }
  if (own.status === 'unreachable' || own.status === 'error') {
    return (
      <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        <p className="font-bold">{own.message || 'Could not load the feed.'}</p>
        <button type="button" onClick={own.retry} className={`mt-1 min-h-[36px] cursor-pointer font-semibold underline ${focus}`}>
          Try again
        </button>
      </div>
    );
  }
  if (own.posts === null) return <FeedSkeleton />;
  if (own.posts.length === 0) {
    return (
      <div className={`${card} px-6 py-10 text-center`} data-testid="org-feed-empty">
        <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#eff4ff] text-[#3525cd]">
          <FileText className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <p className="font-heading mt-3 text-base font-semibold text-[#0b1c30]">
          Nothing published yet. Posts this account publishes will appear here.
        </p>
        <Link
          href="/create"
          className={`mt-4 inline-flex min-h-[40px] items-center rounded-xl bg-[#eff4ff] px-4 text-sm font-semibold text-[#3525cd] hover:bg-[#e5eeff] ${focus}`}
        >
          Create a post
        </Link>
      </div>
    );
  }

  return (
    <>
      <p className="px-1 text-xs font-medium text-[#565e74]" aria-live="polite">
        {own.posts.length} {own.posts.length === 1 ? 'post' : 'posts'}
      </p>
      <div className="space-y-5" data-testid="org-feed-list">
        {own.posts.map((p) => (
          <div key={`${p.id}:${fresh[p.id] ? JSON.stringify(fresh[p.id]) : ''}`}>
            <PostCard post={fresh[p.id] ? { ...p, stats: fresh[p.id] } : p} />
            <PostInsightsRow postType={p.postType} insight={insights[p.id]} />
          </div>
        ))}
      </div>
      {own.nextCursor !== null ? (
        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={own.loadMore}
            disabled={own.loadingMore}
            data-testid="org-feed-load-more"
            className={`min-h-[44px] cursor-pointer rounded-xl border border-[#E2E8F0] bg-white px-6 text-sm font-semibold text-[#3525cd] shadow-sm transition-colors hover:bg-[#eff4ff] disabled:cursor-not-allowed disabled:text-slate-400 ${focus}`}
          >
            {own.loadingMore ? 'Loading…' : 'Load more'}
          </button>
        </div>
      ) : (
        <p className="flex items-center gap-3 px-2 py-2 text-xs font-medium text-[#777587]" data-testid="org-feed-end">
          <span aria-hidden="true" className="h-px flex-1 bg-[#d5def0]" />
          You are all caught up
          <span aria-hidden="true" className="h-px flex-1 bg-[#d5def0]" />
        </p>
      )}
    </>
  );
}
