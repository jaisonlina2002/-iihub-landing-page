'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { POST_DOMAINS } from '@/components/landing/content';
import type { PostRecord } from '@/lib/posts/api';
import { postTypeLabel } from '@/lib/posts/types';

import Avatar from './Avatar';

/**
 * The stream of posts, filtered by domain, as pill buttons and white cards like
 * the prototype's feed. Posts from other people need a feed service, which does
 * not exist yet; until then it lists the person's own saved drafts (from the
 * posts service) with Resume and Delete, and says so.
 */

const TONES = [
  'text-indigo-600 bg-indigo-50',
  'text-emerald-600 bg-emerald-50',
  'text-amber-600 bg-amber-50',
  'text-sky-600 bg-sky-50',
] as const;

const domainIndex = (type: string) => POST_DOMAINS.findIndex((d) => d.items.includes(type));

export default function FeedList({
  name,
  avatarUrl,
  drafts,
  error,
  onRemove,
}: {
  name: string;
  avatarUrl?: string;
  /** null while loading. */
  drafts: PostRecord[] | null;
  error?: string | null;
  onRemove: (id: string) => void;
}) {
  const [filter, setFilter] = useState('All');

  const shown = useMemo(
    () =>
      (drafts ?? []).filter(
        (d) => filter === 'All' || POST_DOMAINS[domainIndex(postTypeLabel(d.postType))]?.title === filter,
      ),
    [drafts, filter],
  );

  return (
    <section aria-label="Feed" className="space-y-3">
      <div role="group" aria-label="Filter by domain" className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {['All', ...POST_DOMAINS.map((d) => d.title)].map((label) => (
          <button
            key={label}
            type="button"
            onClick={() => setFilter(label)}
            aria-pressed={filter === label}
            className={`shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[11px] font-bold transition-colors ${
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
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </p>
      ) : null}

      {drafts === null ? <p className="py-6 text-center text-xs text-slate-500">Loading…</p> : null}

      {drafts !== null && shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-9 text-center">
          <p className="text-sm font-extrabold text-[#0F172A]">
            {drafts.length === 0 ? 'Nothing in your feed yet' : 'Nothing in this domain'}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500">
            Posts from the people and organisations you follow will appear here once the feed opens. Your saved drafts show here.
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
          const tags = d.details.tags ?? [];
          return (
            <article key={d.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-indigo-200 hover:shadow-sm">
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-extrabold ${tone}`}>
                  {label.charAt(0)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-[10px] font-bold uppercase ${tone.split(' ')[0]}`}>{label}</p>
                  <h2 className="truncate text-xs font-extrabold text-[#0F172A]">{d.title || 'Untitled draft'}</h2>
                </div>
                <span className="shrink-0 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-700">
                  Draft
                </span>
              </div>
              {d.body ? <p className="mt-2 line-clamp-3 whitespace-pre-line text-xs leading-5 text-slate-600">{d.body}</p> : null}
              {tags.length > 0 ? (
                <ul className="mt-2 flex flex-wrap gap-1" aria-label="Tags">
                  {tags.map((t) => (
                    <li key={t} className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-600">#{t}</li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-[10px] text-slate-500">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Avatar src={avatarUrl} name={name} size={18} />
                  <span className="truncate">
                    {name || 'You'} · <time dateTime={d.updatedAt}>{new Date(d.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</time>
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
    </section>
  );
}
