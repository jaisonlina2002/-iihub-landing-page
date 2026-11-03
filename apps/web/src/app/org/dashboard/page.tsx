'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import AppShell from '@/components/app/AppShell';
import { TYPE_LABELS, VerifiedBadge, initials, pagePath } from '@/components/org/OrgPage';
import OrgWorkspace from '@/components/org/OrgWorkspace';
import { orgDashboardPreview, orgPreview } from '@/lib/org/preview';
import {
  OrgProfileError,
  getOrgDashboard,
  getOrgProfile,
  type OrgActivity,
  type OrgDashboard,
  type OrgDashboardPost,
  type OrgProfileView,
} from '@/lib/api/orgProfile';
import { postTypeLabel } from '@/lib/posts/types';

/**
 * The organisation admin's dashboard overview. Nothing here is invented: the
 * status, completeness and verification come from GET /api/org/profile, and
 * every count, post, credit entry and activity item from GET /api/org/dashboard,
 * counted for this organisation's own account. Figures the platform cannot
 * produce yet (applications; an institution's students and mentors, TC_COL_002)
 * are shown as "Not available", never as a number.
 */

const FIELD_LABELS: Record<string, string> = {
  about: 'About',
  city: 'City',
  website: 'Website',
  industry: 'Industry',
  sizeBand: 'Company size',
  state: 'State',
};

const STATUS: Record<string, { label: string; tone: string; dot: string; help: string }> = {
  approved: {
    label: 'Approved',
    tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    dot: 'bg-emerald-500',
    help: 'Your page is live for everyone signed in to I2HUB.',
  },
  pending_approval: {
    label: 'Waiting for approval',
    tone: 'bg-amber-50 text-amber-900 ring-amber-200',
    dot: 'bg-amber-500',
    help: 'The platform team is reviewing your organisation. You can keep editing your page.',
  },
  rejected: {
    label: 'Not approved',
    tone: 'bg-rose-50 text-rose-800 ring-rose-200',
    dot: 'bg-rose-500',
    help: 'Your organisation was not approved.',
  },
  suspended: {
    label: 'Suspended',
    tone: 'bg-rose-50 text-rose-800 ring-rose-200',
    dot: 'bg-rose-500',
    help: 'Your organisation is suspended.',
  },
};

/** How a credit entry reads in the list (credit_ledger.reason). */
const CREDIT_REASONS: Record<string, string> = {
  publish: 'Post published',
  top_up: 'Credits added',
  dev_seed: 'Starter credits',
  refund: 'Refund',
  adjustment: 'Adjustment',
};

const formatNumber = (n: number) => n.toLocaleString('en-IN');
const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const sectionTitle = 'font-heading text-lg font-bold text-slate-900';

function activityText(item: OrgActivity, kind: OrgProfileView['kind']): string {
  const noun = kind === 'institution' ? 'Institution' : 'Organisation';
  switch (item.kind) {
    case 'registered':
      return `${noun} registered on I2HUB`;
    case 'domain_verified':
      return 'Work email domain verified';
    case 'approved':
      return 'Approved by the I2HUB team';
    case 'reinstated':
      return 'Reinstated by the I2HUB team';
    case 'rejected':
      return 'Not approved by the I2HUB team';
    case 'suspended':
      return 'Suspended by the I2HUB team';
    default:
      return 'Post published';
  }
}

/* --------------------------------------------------------------- figures */

function SummaryCard({
  label,
  value,
  help,
  unavailable,
}: {
  label: string;
  value?: number | string;
  help?: string;
  unavailable?: boolean;
}) {
  return (
    <div className={`${card} p-5`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      {unavailable ? (
        <p className="mt-2 text-sm font-semibold text-slate-500">Not available</p>
      ) : (
        <p className="font-heading mt-2 text-3xl font-extrabold text-slate-900">
          {typeof value === 'number' ? formatNumber(value) : value}
        </p>
      )}
      {help ? <p className="mt-1 text-xs text-slate-600">{help}</p> : null}
    </div>
  );
}

function PostRow({ post }: { post: OrgDashboardPost }) {
  const published = post.status === 'published';
  const title = post.title?.trim() || 'Untitled draft';
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
      <div className="min-w-0 flex-1">
        {published ? (
          <Link href={`/post/${post.id}`} className={`break-words text-sm font-semibold text-slate-900 hover:underline ${focus}`}>
            {title}
          </Link>
        ) : (
          <p className="break-words text-sm font-semibold text-slate-900">{title}</p>
        )}
        <p className="mt-0.5 text-xs text-slate-500">
          {postTypeLabel(post.postType)} ·{' '}
          {published && post.publishedAt
            ? `Published ${formatDate(post.publishedAt)}`
            : `Edited ${formatDate(post.updatedAt)}`}
        </p>
        {published ? (
          <p className="mt-1 text-xs text-slate-600">
            {formatNumber(post.likes)} likes · {formatNumber(post.comments)} comments ·{' '}
            {formatNumber(post.reshares)} reshares
          </p>
        ) : null}
      </div>
      <span
        className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
          published ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'
        }`}
      >
        {published ? 'Published' : 'Draft'}
      </span>
    </li>
  );
}

function FiguresSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className={`${card} h-[104px] animate-pulse bg-slate-50`} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ page */

export default function OrgDashboardPage() {
  const [view, setView] = useState<OrgProfileView | null>(null);
  const [error, setError] = useState<OrgProfileError | null>(null);
  const [figures, setFigures] = useState<OrgDashboard | null>(null);
  const [figuresError, setFiguresError] = useState<string | null>(null);

  const loadFigures = useCallback(() => {
    setFiguresError(null);
    setFigures(null);
    getOrgDashboard()
      .then(setFigures)
      .catch((e: unknown) =>
        setFiguresError(
          e instanceof OrgProfileError ? e.message : 'Something went wrong. Please try again.',
        ),
      );
  }, []);

  useEffect(() => {
    let cancelled = false;
    const sample = orgPreview(window.location.search);
    if (sample) {
      setView(sample);
      setFigures(orgDashboardPreview(window.location.search));
      return;
    }
    loadFigures();
    getOrgProfile()
      .then((data) => {
        if (!cancelled) setView(data);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(
            e instanceof OrgProfileError
              ? e
              : new OrgProfileError('Something went wrong. Please try again.'),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadFigures]);

  if (error) {
    return (
      <AppShell variant="org">
        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
          <section className={`${card} space-y-4 p-6 text-center`}>
            <p role="alert" className="text-sm font-medium text-rose-700">
              {error.message}
            </p>
            <Link
              href="/org/login"
              className="inline-block rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Organisation sign in
            </Link>
          </section>
        </div>
      </AppShell>
    );
  }

  const shell = (children: React.ReactNode) => (
    <AppShell variant="org">
      <OrgWorkspace>{children}</OrgWorkspace>
    </AppShell>
  );

  if (!view) return shell(<p className="text-center text-sm text-slate-500">Loading…</p>);

  const status = STATUS[view.status] ?? STATUS.pending_approval;
  const { percent, missing } = view.completeness;
  const publicPath = view.slug ? pagePath({ kind: view.kind, slug: view.slug }) : null;
  const isInstitution = view.kind === 'institution';

  return shell(
    <>
      {/* Header: who and where the organisation stands. */}
      <header className={`${card} flex flex-wrap items-center gap-4 p-5 sm:p-6`}>
        <span
          aria-hidden="true"
          className="font-heading flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-indigo-900 text-lg font-black text-white"
        >
          {initials(view.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {isInstitution ? 'Institution dashboard' : 'Organisation dashboard'}
          </p>
          <h1 className="font-heading truncate text-2xl font-extrabold tracking-tight text-slate-900">
            {view.name}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span>{TYPE_LABELS[view.type] ?? view.type}</span>
            {view.verified ? <VerifiedBadge domain={view.domain} /> : null}
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${status.tone}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} aria-hidden="true" />
              {status.label}
            </span>
          </div>
        </div>
        {figures ? (
          <div className="text-right">
            <p className="text-sm font-semibold text-slate-900">{figures.viewer.name}</p>
            <p className="text-xs text-slate-500">
              Admin{figures.viewer.designation ? ` · ${figures.viewer.designation}` : ''}
            </p>
          </div>
        ) : null}
      </header>

      {/* Summary cards. */}
      <section aria-labelledby="dash-summary">
        <h2 id="dash-summary" className="sr-only">
          Summary
        </h2>
        {figuresError ? (
          <div className={`${card} p-5`}>
            <p role="alert" className="text-sm text-rose-700">
              {figuresError}
            </p>
            <button
              type="button"
              onClick={loadFigures}
              className={`mt-3 inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${focus}`}
            >
              Try again
            </button>
          </div>
        ) : figures ? (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
            <SummaryCard label="Members" value={figures.members.active} help="One admin per organisation today." />
            <SummaryCard label="Published posts" value={figures.posts.published} />
            <SummaryCard label="Drafts" value={figures.posts.drafts} />
            <SummaryCard label="Applications" unavailable help="Applications are not part of I2HUB yet." />
            <SummaryCard
              label="Verification"
              value={status.label}
              help={view.verified ? 'Work email domain verified.' : 'Domain not verified yet.'}
            />
            {isInstitution ? (
              <SummaryCard label="Students & mentors" unavailable help="Needs students linked to your institute first." />
            ) : (
              <SummaryCard label="Credit balance" value={figures.credits.balance} help="Publishing a post uses 1 credit." />
            )}
          </div>
        ) : (
          <FiguresSkeleton />
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Pending actions: what needs the admin's attention. */}
          <section className={`${card} p-5 sm:p-6`} aria-labelledby="dash-pending">
            <h2 id="dash-pending" className={sectionTitle}>
              Needs your attention
            </h2>
            <ul className="mt-2 divide-y divide-slate-100">
              {view.status !== 'approved' ? (
                <li className="py-3 text-sm">
                  <p className="font-semibold text-slate-900">{status.label}</p>
                  <p className="mt-0.5 text-slate-600">{status.help}</p>
                  {view.statusReason ? (
                    <p className="mt-1 text-slate-700">Reason: {view.statusReason}</p>
                  ) : null}
                </li>
              ) : null}
              {missing.map((field) => (
                <li key={field}>
                  <Link
                    href="/org/profile-setup"
                    className={`group flex min-h-[48px] items-center justify-between gap-3 rounded-lg text-sm text-slate-700 hover:text-slate-900 ${focus}`}
                  >
                    <span className="flex items-center gap-3">
                      <span aria-hidden="true" className="h-4 w-4 rounded-full border-2 border-slate-300 group-hover:border-indigo-500" />
                      Add {FIELD_LABELS[field] ?? field}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">&rarr;</span>
                  </Link>
                </li>
              ))}
            </ul>
            {view.status === 'approved' && missing.length === 0 ? (
              <p className="mt-2 text-sm font-medium text-emerald-700">Nothing needs your attention. Nice work.</p>
            ) : null}
          </section>

          {/* Recent activity. */}
          <section className={`${card} p-5 sm:p-6`} aria-labelledby="dash-activity">
            <h2 id="dash-activity" className={sectionTitle}>
              Recent activity
            </h2>
            {!figures ? (
              <p className="mt-2 text-sm text-slate-500">{figuresError ? 'Not loaded.' : 'Loading…'}</p>
            ) : figures.activity.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">No activity yet.</p>
            ) : (
              <ol className="mt-2 divide-y divide-slate-100">
                {figures.activity.map((item, index) => (
                  <li key={`${item.kind}-${item.at}-${index}`} className="py-2.5 text-sm">
                    <p className="text-slate-800">
                      {item.kind === 'post_published' && item.postId ? (
                        <>
                          Published{' '}
                          <Link href={`/post/${item.postId}`} className={`font-semibold hover:underline ${focus}`}>
                            {item.title?.trim() || 'a post'}
                          </Link>
                        </>
                      ) : (
                        activityText(item, view.kind)
                      )}
                    </p>
                    {item.reason ? <p className="text-xs text-slate-600">Reason: {item.reason}</p> : null}
                    <p className="text-xs text-slate-500">{formatDate(item.at)}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* The organisation's posts. */}
          <section className={`${card} p-5 sm:p-6`} aria-labelledby="dash-posts">
            <h2 id="dash-posts" className={sectionTitle}>
              Your posts
            </h2>
            {!figures ? (
              <p className="mt-2 text-sm text-slate-500">{figuresError ? 'Not loaded.' : 'Loading…'}</p>
            ) : figures.recentPosts.length > 0 ? (
              <ul className="mt-2 divide-y divide-slate-100">
                {figures.recentPosts.map((post) => (
                  <PostRow key={post.id} post={post} />
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                No posts yet. Openings, challenges and updates your organisation publishes will appear
                here with their likes, comments and reshares.
              </p>
            )}
          </section>
        </div>

        <div className="space-y-6">
          {/* Quick actions: only what works today. */}
          <section className={`${card} p-5`} aria-labelledby="dash-actions">
            <h2 id="dash-actions" className={sectionTitle}>
              Quick actions
            </h2>
            <div className="mt-3 flex flex-col gap-2">
              <Link
                href="/org/profile-setup"
                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 hover:bg-indigo-700 ${focus}`}
              >
                Edit profile
              </Link>
              {publicPath ? (
                <Link
                  href={publicPath}
                  className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${focus}`}
                >
                  View public page
                </Link>
              ) : null}
            </div>
          </section>

          <section className={`${card} p-5`} aria-labelledby="dash-complete">
            <h2 id="dash-complete" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Page completeness
            </h2>
            <p className="font-heading mt-2 text-4xl font-extrabold text-slate-900">{percent}%</p>
            <div
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Page completeness"
              className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"
            >
              <div className="h-full rounded-full bg-indigo-600" style={{ width: `${percent}%` }} />
            </div>
          </section>

          {figures ? (
            <>
              <section className={`${card} p-5`} aria-labelledby="dash-engagement">
                <h2 id="dash-engagement" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Engagement
                </h2>
                <p className="font-heading mt-2 text-3xl font-extrabold text-slate-900">
                  {formatNumber(figures.engagement.likes + figures.engagement.comments + figures.engagement.reshares)}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {formatNumber(figures.engagement.likes)} likes · {formatNumber(figures.engagement.comments)} comments ·{' '}
                  {formatNumber(figures.engagement.reshares)} reshares
                </p>
              </section>

              <section className={`${card} p-5`} aria-labelledby="dash-credits">
                <h2 id="dash-credits" className={sectionTitle}>
                  Credits
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Balance: <span className="font-semibold text-slate-900">{formatNumber(figures.credits.balance)}</span>
                </p>
                {figures.credits.recent.length > 0 ? (
                  <ul className="mt-2 divide-y divide-slate-100">
                    {figures.credits.recent.map((entry, index) => (
                      <li key={`${entry.createdAt}-${index}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <span className="min-w-0">
                          <span className="block text-slate-800">{CREDIT_REASONS[entry.reason] ?? entry.reason}</span>
                          <span className="block text-xs text-slate-500">{formatDate(entry.createdAt)}</span>
                        </span>
                        <span className={`font-semibold ${entry.amount < 0 ? 'text-slate-700' : 'text-emerald-700'}`}>
                          {entry.amount > 0 ? `+${formatNumber(entry.amount)}` : `−${formatNumber(-entry.amount)}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-slate-600">No credit activity yet.</p>
                )}
                <p className="mt-3 text-xs text-slate-500">Buying more credits is not available yet.</p>
              </section>
            </>
          ) : null}
        </div>
      </div>
    </>,
  );
}
