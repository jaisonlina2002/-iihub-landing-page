'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { POST_DOMAINS } from '@/features/landing/content';
import { tagsOf, type PostRecord } from '@/features/post/api';
import { postTypeLabel } from '@/features/post/types';

import Avatar from '../../../shared/ui/Avatar';
import { SkeletonAvatar, SkeletonLine, SkeletonRegion } from '@/shared/ui/Skeleton';
import { formatDateTime } from '@/shared/utils/preferences';

/**
 * The "My drafts" tab of the feed: the account's own saved drafts (from the
 * posts service) with Resume and Delete, filtered by domain as pill buttons.
 * Published posts from everyone render in the All posts tab (usePublishedFeed
 * driving PostCard on the feed page).
 *
 * States it owns: loading (null, no error), the empty list, a failed load
 * with the server's words plus a retry, and a "Load more" seam whenever the
 * server's `total` is larger than what is on screen.
 */

const TONES = [
  'text-indigo-600 bg-indigo-50',
  'text-emerald-600 bg-emerald-50',
  'text-amber-600 bg-amber-50',
  'text-sky-600 bg-sky-50',
] as const;

const domainIndex = (type: string) => POST_DOMAINS.findIndex((d) => d.items.includes(type));

export default function DraftList({
  name,
  avatarUrl,
  drafts,
  error,
  total,
  loadingMore,
  onRemove,
  onRetry,
  onLoadMore,
}: {
  name: string;
  avatarUrl?: string;
  /** null while loading (and after a failed first load — `error` says which). */
  drafts: PostRecord[] | null;
  error?: string | null;
  /** The server's full count, when known — drives the Load more seam. */
  total?: number;
  loadingMore?: boolean;
  onRemove: (id: string) => void;
  /** Repeats the ask that failed. */
  onRetry?: () => void;
  /** Fetches the next page behind the drafts already shown. */
  onLoadMore?: () => void;
}) {
  const [filter, setFilter] = useState('All');

  const shown = useMemo(
    () =>
      (drafts ?? []).filter(
        (d) => filter === 'All' || POST_DOMAINS[domainIndex(postTypeLabel(d.postType))]?.title === filter,
      ),
    [drafts, filter],
  );

  const remaining =
    drafts !== null && typeof total === 'number' ? total - drafts.length : 0;

  return (
    <section aria-label="Feed" className="space-y-3">
      <div role="group" aria-label="Filter by domain" className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {['All', ...POST_DOMAINS.map((d) => d.title)].map((label) => (
          <button
            key={label}
            type="button"
            onClick={() => setFilter(label)}
            aria-pressed={filter === label}
            className={`shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
              filter === label
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
        >
          <span>{error}</span>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="shrink-0 cursor-pointer rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-rose-300"
            >
              Try again
            </button>
          ) : null}
        </div>
      ) : null}

      {drafts === null && !error ? <DraftsSkeleton /> : null}

      {drafts !== null && shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-9 text-center">
          <p className="text-sm font-extrabold text-[#0F172A]">
            {drafts.length === 0 ? 'Nothing in your feed yet' : 'Nothing in this domain'}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500">
            Drafts you save show up here; published posts live in the All posts tab. Your drafts keep their type and
            tags until you publish or delete them.
          </p>
          <Link href="/create" className="mt-4 inline-flex min-h-[40px] items-center rounded-xl bg-indigo-600 px-5 text-xs font-bold text-white hover:bg-indigo-700">
            Start a post
          </Link>
        </div>
      ) : null}

      <div className="grid gap-2.5 md:grid-cols-2">
        {shown.map((d) => {
          const label = postTypeLabel(d.postType);
          const i = domainIndex(label);
          const tone = TONES[(i < 0 ? 0 : i) % TONES.length];
          const tags = tagsOf(d.details);
          return (
            <article key={d.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-indigo-200 hover:shadow-sm">
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-extrabold ${tone}`}>
                  {label.charAt(0)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-[11px] font-bold uppercase ${tone.split(' ')[0]}`}>{label}</p>
                  <h2 className="truncate text-xs font-extrabold text-[#0F172A]">{d.title || 'Untitled draft'}</h2>
                </div>
                <span className="shrink-0 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 tabular-nums text-[11px] font-bold uppercase text-amber-700">
                  Draft
                </span>
              </div>
              {d.body ? <p className="mt-2 line-clamp-3 whitespace-pre-line text-xs leading-5 text-slate-600">{d.body}</p> : null}
              {tags.length > 0 ? (
                <ul className="mt-2 flex flex-wrap gap-1" aria-label="Tags">
                  {tags.map((t) => (
                    <li key={t} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-600">#{t}</li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs text-slate-500">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Avatar src={avatarUrl} name={name} size={18} />
                  <span className="truncate">
                    {name || 'You'} ·{' '}
                    <time dateTime={d.updatedAt}>
                      {formatDateTime(d.updatedAt)}
                    </time>
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <Link href={`/create?draft=${d.id}`} className="font-bold text-indigo-600 hover:underline">
                    Resume
                  </Link>
                  <button type="button" onClick={() => onRemove(d.id)} className="cursor-pointer font-bold text-rose-500 hover:underline">
                    Delete
                  </button>
                </span>
              </div>
            </article>
          );
        })}
      </div>

      {drafts !== null && onLoadMore && remaining > 0 ? (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
          >
            {loadingMore ? 'Loading…' : `Load more (${remaining} more)`}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** Draft cards while the drafts load, in the same two-column grid and card shape. */
function DraftsSkeleton() {
  return (
    <SkeletonRegion label="Loading your drafts…" testId="drafts-skeleton">
      <div className="grid gap-2.5 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-center gap-2.5">
              <SkeletonAvatar size={36} square />
              <div className="flex-1 space-y-1.5">
                <SkeletonLine soft className="h-2.5 w-1/3" />
                <SkeletonLine className="h-3 w-3/4" />
              </div>
            </div>
            <SkeletonLine soft className="mt-3 h-3 w-full" />
            <SkeletonLine soft className="mt-1.5 h-3 w-4/5" />
            <SkeletonLine soft className="mt-4 h-3 w-1/2" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
