'use client';

import Link from 'next/link';
import { useState } from 'react';

import PostCard from '@/components/app/PostCard';
import PostModal from '@/components/app/PostModal';
import { FileText, LayoutGrid } from 'lucide-react';
import OrgShell from '@/components/org/OrgShell';
import { useOrgKind } from '@/components/org/org-session';
import type { PostStats } from '@/lib/api/engagement';
import { useMyFeed } from '@/lib/posts/useMyFeed';
import { usePublishedFeed } from '@/lib/posts/usePublishedFeed';

/**
 * The organisation workspace's feed (M2-5-PST-09, account=mine): two tabs.
 *
 *   - The account's own posts, scoped by `GET /api/feed?account=mine` —
 *     keyset-paginated, no total, resolved from the session on the server.
 *     The tab is named for the account kind: an organisation reads
 *     "Organisation posts", an institution reads "Institution posts".
 *   - "All posts" is the platform's existing global feed, unchanged
 *     (offset + total + domain pills), read through the same hook the
 *     individual home page uses.
 *
 * Both hooks fetch on mount, exactly as the home page mounts its drafts and
 * feed hooks together; only the selected tab renders.
 */

const card = 'rounded-2xl border border-[#c3ceec] bg-white shadow-[0_1px_3px_rgba(30,27,75,0.08)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]';

/** The four domain ids, in the same order the individual feed lists them. */
const DOMAINS = [
  { id: undefined, title: 'All Activity' },
  { id: 'academic_research', title: 'Academic & Research' },
  { id: 'ventures_innovation', title: 'Ventures & Innovation' },
  { id: 'talent_opportunities', title: 'Talent & Opportunities' },
  { id: 'ecosystem_enablement', title: 'Ecosystem & Labs' },
] as const;

type Tab = 'own' | 'all';

/** One shared skeleton for both tabs' first load. */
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
          <div className="mt-3 space-y-2">
            <div className="h-3.5 w-full rounded bg-[#eff4ff]" />
            <div className="h-3.5 w-11/12 rounded bg-[#eff4ff]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function OrgFeedPage() {
  const kind = useOrgKind();
  const own = useMyFeed();
  const all = usePublishedFeed();
  const [tab, setTab] = useState<Tab>('own');
  const [opened, setOpened] = useState<{ id: string; comment: boolean } | null>(null);
  const [fresh, setFresh] = useState<Record<string, PostStats>>({});
  const closeOpened = () => setOpened(null);

  // The own tab is named for what the account IS; until the session answers,
  // a neutral word stands in rather than guessing the kind.
  const ownLabel = kind === 'institution' ? 'Institution posts' : kind === 'organization' ? 'Organisation posts' : 'Our posts';

  const feed = tab === 'own' ? own : all;

  // Both feeds arrive newest first from the server; this screen adds no sort
  // of its own, so the order on screen is the order the API promised.
  const list = tab === 'own' ? own.posts : all.posts;
  // Read once: by the time the footer renders, the global tab has passed its
  // own null check (this screen showed the skeleton otherwise).
  const allCount = all.posts?.length ?? 0;

  return (
    <OrgShell>
      <header className={`${card} flex flex-wrap items-start justify-between gap-3 p-5 sm:p-6`}>
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">Feed</h1>
          <p className="mt-1 text-sm text-slate-600">
            {tab === 'own'
              ? 'Posts published by this account, newest first.'
              : 'Every published post on the platform.'}
          </p>
        </div>
        <Link
          href="/create"
          className={`inline-flex min-h-[40px] items-center rounded-xl bg-[#3525cd] px-4 text-sm font-semibold text-white shadow-md shadow-[#3525cd]/25 hover:bg-[#2b1ea8] ${focus}`}
        >
          Create post
        </Link>
      </header>

      <div role="tablist" aria-label="Feed" className="flex gap-1.5">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'own'}
          onClick={() => setTab('own')}
          className={`cursor-pointer whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${focus} ${
            tab === 'own'
              ? 'border-[#3525cd] bg-[#3525cd] text-white'
              : 'border-[#d5deff] bg-white text-[#2b3a55] hover:bg-[#f4f7ff]'
          }`}
        >
          {ownLabel}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'all'}
          onClick={() => setTab('all')}
          className={`cursor-pointer whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${focus} ${
            tab === 'all'
              ? 'border-[#3525cd] bg-[#3525cd] text-white'
              : 'border-[#d5deff] bg-white text-[#2b3a55] hover:bg-[#f4f7ff]'
          }`}
        >
          All posts
        </button>
      </div>

      {tab === 'all' ? (
        <div className="flex flex-wrap items-center gap-2" data-testid="domain-pills">
          {DOMAINS.map((d) => {
            const active = all.domain === d.id;
            return (
              <button
                key={d.id ?? 'all'}
                type="button"
                onClick={() => all.setDomain(d.id === undefined || active ? undefined : d.id)}
                data-active={active}
                className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${focus} ${
                  active ? 'border-[#3525cd] bg-[#3525cd] text-white' : 'border-[#d5deff] bg-white text-[#2b3a55] hover:bg-[#f4f7ff]'
                }`}
              >
                {d.id === undefined ? <LayoutGrid className="h-4 w-4 opacity-80" strokeWidth={1.9} aria-hidden="true" /> : null}
                <span>{d.title}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* The states both tabs share, one per situation. */}
      {feed.status === 'expired' ? (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <p className="font-bold">Your session has ended.</p>
          <Link href="/org/login" className="mt-1 inline-block font-semibold underline">
            Sign in again
          </Link>
        </div>
      ) : feed.status === 'unknown' ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <p className="font-bold">The feed came back in a shape this screen does not understand.</p>
          <button type="button" onClick={feed.retry} className={`mt-1 min-h-[36px] cursor-pointer font-semibold underline ${focus}`}>
            Try again
          </button>
        </div>
      ) : feed.status === 'unreachable' || feed.status === 'error' ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <p className="font-bold">{feed.message || 'Could not load the feed.'}</p>
          <button type="button" onClick={feed.retry} className={`mt-1 min-h-[36px] cursor-pointer font-semibold underline ${focus}`}>
            Try again
          </button>
        </div>
      ) : feed.posts === null ? (
        <FeedSkeleton />
      ) : feed.posts.length === 0 ? (
        <div className={`${card} px-6 py-10 text-center`} data-testid="org-feed-empty">
          <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#eff4ff] text-[#3525cd]">
            <FileText className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <p className="font-heading mt-3 text-base font-semibold text-[#0b1c30]">
            {tab === 'own'
              ? 'Nothing published yet. Posts this account publishes will appear here.'
              : 'Nothing published here yet.'}
          </p>
          {tab === 'all' && all.domain ? (
            <button
              type="button"
              onClick={() => all.setDomain(undefined)}
              className={`mt-4 min-h-[40px] cursor-pointer rounded-xl bg-[#eff4ff] px-4 text-sm font-semibold text-[#3525cd] hover:bg-[#e5eeff] ${focus}`}
            >
              Show all posts
            </button>
          ) : null}
        </div>
      ) : (
        <>
          {tab === 'all' ? (
            <p className="px-1 text-xs font-medium text-[#565e74]" aria-live="polite">
              Showing {list?.length ?? 0} of {all.total} {all.total === 1 ? 'post' : 'posts'}
            </p>
          ) : (
            <p className="px-1 text-xs font-medium text-[#565e74]" aria-live="polite">
              {list?.length ?? 0} {list?.length === 1 ? 'post' : 'posts'}
            </p>
          )}
          <div className="space-y-5" data-testid="org-feed-list">
            {(list ?? []).map((p) => (
              <PostCard
                key={`${p.id}:${fresh[p.id] ? JSON.stringify(fresh[p.id]) : ''}`}
                post={fresh[p.id] ? { ...p, stats: fresh[p.id] } : p}
                onOpen={(id, o) => setOpened({ id, comment: o?.comment === true })}
              />
            ))}
          </div>
          {/* Own tab: a cursor means more. Global tab: the count decides. */}
          {tab === 'own' ? (
            own.nextCursor !== null ? (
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
            )
          ) : allCount < all.total ? (
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={all.loadMore}
                disabled={all.loadingMore}
                data-testid="org-feed-load-more"
                className={`min-h-[44px] cursor-pointer rounded-xl border border-[#E2E8F0] bg-white px-6 text-sm font-semibold text-[#3525cd] shadow-sm transition-colors hover:bg-[#eff4ff] disabled:cursor-not-allowed disabled:text-slate-400 ${focus}`}
              >
                {all.loadingMore ? 'Loading…' : `Load more (${allCount} of ${all.total})`}
              </button>
            </div>
          ) : all.total > 0 ? (
            <p className="flex items-center gap-3 px-2 py-2 text-xs font-medium text-[#777587]" data-testid="org-feed-end">
              <span aria-hidden="true" className="h-px flex-1 bg-[#d5def0]" />
              You are all caught up
              <span aria-hidden="true" className="h-px flex-1 bg-[#d5def0]" />
            </p>
          ) : null}
        </>
      )}

      {opened ? (
        <PostModal
          postId={opened.id}
          focusComment={opened.comment}
          onClose={closeOpened}
          onStats={(id, s) => setFresh((m) => ({ ...m, [id]: s }))}
        />
      ) : null}
    </OrgShell>
  );
}
