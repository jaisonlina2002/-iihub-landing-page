'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { POST_DOMAINS } from '@/components/landing/content';
import { loadDrafts, removeDraft, type PostDraft } from '@/lib/posts/drafts';

import Avatar from './Avatar';

/**
 * The stream of posts, filtered by domain. Posts from other people need the
 * posts service, which does not exist yet; until then it lists the person's own
 * drafts (kept on this device) and says so.
 */

const domainOf = (type: string) => POST_DOMAINS.find((d) => d.items.includes(type))?.title ?? '';

export default function FeedList({ name, avatarUrl }: { name: string; avatarUrl?: string }) {
  const [drafts, setDrafts] = useState<PostDraft[] | null>(null);
  const [filter, setFilter] = useState('All');

  useEffect(() => setDrafts(loadDrafts()), []);

  const shown = useMemo(
    () => (drafts ?? []).filter((d) => filter === 'All' || domainOf(d.type) === filter),
    [drafts, filter],
  );

  function remove(id: string) {
    removeDraft(id);
    setDrafts(loadDrafts());
  }

  return (
    <section aria-label="Feed" className="space-y-3">
      <div role="group" aria-label="Filter by domain" className="flex gap-1 overflow-x-auto border-b border-slate-300 [scrollbar-width:none]">
        {['All', ...POST_DOMAINS.map((d) => d.title)].map((label) => (
          <button
            key={label}
            type="button"
            onClick={() => setFilter(label)}
            aria-pressed={filter === label}
            className={`-mb-px min-h-[44px] shrink-0 cursor-pointer whitespace-nowrap border-b-2 px-3 text-sm font-semibold transition-colors ${
              filter === label ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {drafts === null ? <p className="py-6 text-center text-sm text-slate-500">Loading…</p> : null}

      {drafts !== null && shown.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="font-heading text-base font-bold text-slate-900">
            {drafts.length === 0 ? 'Nothing in your feed yet' : 'Nothing in this domain'}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
            Posts from the people and organisations you follow will appear here once posting opens.
          </p>
          <Link href="/create" className="mt-4 inline-flex min-h-[40px] items-center rounded-full border border-slate-900 px-5 text-sm font-semibold text-slate-900 hover:bg-slate-50">
            Start a post
          </Link>
        </div>
      ) : null}

      {shown.map((d) => (
        <article key={d.id} className="rounded-lg border border-slate-200 bg-white">
          <header className="flex items-start gap-3 px-4 pt-4">
            <Avatar src={avatarUrl} name={name} size={44} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900">{name || 'You'}</p>
              <p className="text-xs text-slate-500">
                <time dateTime={d.createdAt}>
                  {new Date(d.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                </time>
                {' · '}Draft on this device
              </p>
            </div>
            <button type="button" onClick={() => remove(d.id)} className="cursor-pointer rounded-md px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-rose-600">
              Delete
            </button>
          </header>
          <div className="px-4 pb-4 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{d.type}</p>
            {d.title && d.title !== d.body ? <h2 className="mt-1 text-base font-semibold text-slate-900">{d.title}</h2> : null}
            <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-800">{d.body}</p>
            {d.tags.length > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1" aria-label="Tags">
                {d.tags.map((t) => (
                  <li key={t} className="text-sm font-medium text-indigo-700">#{t}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </article>
      ))}
    </section>
  );
}
