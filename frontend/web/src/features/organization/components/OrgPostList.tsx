'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import AppShell from '@/shared/layout/AppShell';
import { OrgPostRowsSkeleton } from '@/shared/layout/PageSkeletons';
import { SkeletonLine } from '@/shared/ui/Skeleton';
import OrgWorkspace from '@/features/organization/components/OrgWorkspace';
import { formatDate } from '@/features/organization/status';
import { displayMessage } from '@shared/api/user-message';
import { useOrgKind } from '@/features/organization/components/org-session';
import {
  PostsError,
  listDrafts,
  listPublished,
  type PostRecord,
  type PublishedPostRecord,
} from '@/features/post/api';
import { postTypeLabel } from '@/features/post/types';

/**
 * "My posts" and "Drafts" in the organisation workspace. Both read the
 * existing posts service (GET /api/posts/published and /api/posts/drafts),
 * which finds the organisation's account from the session - there is no
 * second posts module. Drafts resume in the shared composer (/create), the
 * same screen individuals use: the server resolves the posting account from
 * the session, so there is nothing organisation-specific to build here.
 */

export const PAGE_SIZE = 20;

type Mode = 'published' | 'drafts';

const COPY: Record<Mode, { title: string; count: (n: number) => string; empty: string }> = {
  published: {
    title: 'My posts',
    count: (n) => `${n} published post${n === 1 ? '' : 's'}`,
    empty: 'Nothing published yet. Posts your organisation publishes will be listed here.',
  },
  drafts: {
    title: 'Drafts',
    count: (n) => `${n} draft${n === 1 ? '' : 's'}`,
    empty: 'No drafts.',
  },
};

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const pagerButton = `inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;

interface Loaded {
  items: (PostRecord | PublishedPostRecord)[];
  total: number;
}

function Row({ post, mode }: { post: PostRecord | PublishedPostRecord; mode: Mode }) {
  const title = post.title?.trim() || 'Untitled draft';
  const type = postTypeLabel(post.postType);
  if (mode === 'drafts') {
    return (
      <li className="py-3">
        <Link
          href={`/create?draft=${post.id}`}
          className={`break-words text-sm font-semibold text-slate-900 hover:underline ${focus}`}
        >
          {title}
        </Link>
        <p className="mt-0.5 text-xs text-slate-500">
          {type} · Edited {formatDate(post.updatedAt)}
        </p>
      </li>
    );
  }
  const published = post as PublishedPostRecord;
  return (
    <li className="py-3">
      <Link href={`/post/${post.id}`} className={`break-words text-sm font-semibold text-slate-900 hover:underline ${focus}`}>
        {title}
      </Link>
      <p className="mt-0.5 text-xs text-slate-500">
        {type}
        {published.publishedAt ? ` · Published ${formatDate(published.publishedAt)}` : ''}
        {published.audience === 'institution' ? ' · Institution-only' : ''}
      </p>
      <p className="mt-1 text-xs text-slate-600">
        {published.likes} likes · {published.comments} reviews · {published.reshares} reshares
      </p>
    </li>
  );
}

export default function OrgPostList({ mode }: { mode: Mode }) {
  const kind = useOrgKind();
  // An organisation reaches this page as "Our posts" (its sidebar); an
  // institution's sidebar still calls it "My posts".
  const copy =
    mode === 'published' && kind !== 'institution' ? { ...COPY.published, title: 'Our posts' } : COPY[mode];
  const [page, setPage] = useState(0);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<PostsError | null>(null);

  const load = useCallback(
    (target: number) => {
      setError(null);
      setData(null);
      const offset = target * PAGE_SIZE;
      const request =
        mode === 'published'
          ? listPublished(PAGE_SIZE, offset).then((r) => ({ items: r.posts, total: r.total }))
          : listDrafts(PAGE_SIZE, offset).then((r) => ({ items: r.drafts, total: r.total }));
      request
        .then(setData)
        .catch((e: unknown) =>
          setError(e instanceof PostsError ? e : new PostsError('Something went wrong. Please try again.')),
        );
    },
    [mode],
  );

  useEffect(() => {
    load(page);
  }, [load, page]);

  const lastPage = data ? Math.max(Math.ceil(data.total / PAGE_SIZE) - 1, 0) : 0;
  const from = page * PAGE_SIZE + 1;

  return (
    <AppShell variant="org">
      <OrgWorkspace>
        <header className={`${card} p-5 sm:p-6`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">{copy.title}</h1>
              {data ? (
                <p className="mt-1 text-sm text-slate-600">{copy.count(data.total)}</p>
              ) : (
                <div aria-hidden="true" className="mt-1 flex h-5 items-center">
                  <SkeletonLine soft className="h-3.5 w-28" />
                </div>
              )}
            </div>
            <Link
              href="/create"
              className={`inline-flex min-h-[40px] items-center rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 hover:bg-indigo-700 ${focus}`}
            >
              Create post
            </Link>
          </div>
        </header>

        <section className={`${card} p-5 sm:p-6`} aria-labelledby="post-list-heading">
          <h2 id="post-list-heading" className="sr-only">
            {copy.title} list
          </h2>
          {error ? (
            <div>
              <p role="alert" className="text-sm text-rose-700">
                {displayMessage(error)}
              </p>
              {error.status === 401 ? (
                <Link
                  href="/org/login"
                  className="mt-3 inline-block rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Organisation sign in
                </Link>
              ) : (
                <button type="button" onClick={() => load(page)} className={`mt-3 ${pagerButton}`}>
                  Try again
                </button>
              )}
            </div>
          ) : !data ? (
            <OrgPostRowsSkeleton />
          ) : data.items.length === 0 ? (
            <p className="text-sm text-slate-600">{copy.empty}</p>
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {data.items.map((post) => (
                  <Row key={post.id} post={post} mode={mode} />
                ))}
              </ul>
              {data.total > PAGE_SIZE ? (
                <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">
                    Showing {from}–{from + data.items.length - 1} of {data.total}
                  </p>
                  <div className="flex gap-2">
                    <button type="button" className={pagerButton} disabled={page === 0} onClick={() => setPage(page - 1)}>
                      Previous
                    </button>
                    <button type="button" className={pagerButton} disabled={page >= lastPage} onClick={() => setPage(page + 1)}>
                      Next
                    </button>
                  </div>
                </nav>
              ) : null}
            </>
          )}
        </section>
      </OrgWorkspace>
    </AppShell>
  );
}
