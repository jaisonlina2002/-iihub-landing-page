'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import AppShell from '@/shared/layout/AppShell';
import { OrgWorkspaceSkeleton } from '@/shared/layout/PageSkeletons';
import { SkeletonLine, SkeletonRegion } from '@/shared/ui/Skeleton';
import { TYPE_LABELS, VerifiedBadge, initials, pagePath } from '@/features/organization/components/OrgPage';
import OrgShell from '@/features/organization/components/OrgShell';
import { EngagementTrend, KpiTile, LiveActivity, LiveBadge, TopPosts } from '@/features/organization/components/dashboard/LiveWidgets';
import { fetchNotifications, type NotificationItem } from '@/features/notification/api/notifications';
import { useDashboardLive } from '@/features/organization/useDashboardLive';
import { orgDashboardPreview, orgPreview } from '@/features/organization/preview';
import InstitutionSections from '@/features/organization/components/dashboard/InstitutionSections';
import {
  OrgProfileError,
  getOrgDashboard,
  getOrgProfile,
  type OrgDashboard,
  type OrgDashboardPost,
  type OrgProfileView,
} from '@/features/organization/api/orgProfile';
import { postTypeLabel } from '@/features/post/types';
import { displayMessage } from '@shared/api/user-message';
import { activityText, formatDate, orgStatus } from '@/features/organization/status';

/**
 * The organisation admin's dashboard overview. Nothing here is invented: the
 * status, completeness and verification come from GET /api/org/profile, and
 * every count, post, credit entry and activity item from GET /api/org/dashboard,
 * counted for this organisation's own account. Figures the platform cannot
 * produce yet (an institution's followers and students) are shown as
 * "Not available", never as a number.
 *
 * Live: the server pushes `dashboard:changed` when this account's figures move
 * and `notification:new` for the admin's notifications; the figures are then
 * re-read in place (no skeleton flash) and new activity slides in. If the
 * socket drops, the figures are polled every 30 seconds until it is back.
 */

const FIELD_LABELS: Record<string, string> = {
  about: 'About',
  city: 'City',
  website: 'Website',
  industry: 'Industry',
  sizeBand: 'Company size',
  state: 'State',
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

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const sectionTitle = 'font-heading text-lg font-bold text-slate-900';
const secondaryAction = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${focus}`;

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
        {/* A draft resumes in the composer; a published post opens its page. */}
        <Link
          href={published ? `/post/${post.id}` : `/create?draft=${post.id}`}
          className={`break-words text-sm font-semibold text-slate-900 hover:underline ${focus}`}
        >
          {title}
        </Link>
        <p className="mt-0.5 text-xs text-slate-500">
          {postTypeLabel(post.postType)} ·{' '}
          {published && post.publishedAt
            ? `Published ${formatDate(post.publishedAt)}`
            : `Edited ${formatDate(post.updatedAt)}`}
        </p>
        {published ? (
          <p className="mt-1 text-xs text-slate-600">
            {formatNumber(post.likes)} likes · {formatNumber(post.comments)} reviews ·{' '}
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

/** Lines of a dashboard list (activity, posts) while the figures load. */
function RowsSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="mt-2">
      <ul className="divide-y divide-slate-100">
        {[0, 1, 2].map((i) => (
          <li key={i} className="space-y-1.5 py-2.5">
            <SkeletonLine className="h-3.5 w-3/5" />
            <SkeletonLine soft className="h-3 w-1/4" />
          </li>
        ))}
      </ul>
    </SkeletonRegion>
  );
}

function FiguresSkeleton() {
  return (
    <SkeletonRegion label="Loading your figures…" testId="figures-skeleton">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${card} p-5`}>
            <SkeletonLine soft className="h-3 w-2/3" />
            <SkeletonLine className="mt-2 h-9 w-1/3" />
            <SkeletonLine soft className="mt-1 h-3 w-1/2" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** The 30-day chart and the top-posts card while the figures load, at their real sizes. */
function TrendAndTopSkeleton() {
  return (
    <SkeletonRegion label="Loading your trend and top posts…" testId="trend-skeleton">
      <div className="space-y-6">
        <div className={`${card} p-5 sm:p-6`}>
          <SkeletonLine className="h-5 w-48" />
          <SkeletonLine soft className="mt-2 h-3 w-64 max-w-full" />
          <div className="mt-3 flex h-44 items-end gap-1">
            {Array.from({ length: 30 }, (_, i) => (
              <div key={i} style={{ height: `${20 + ((i * 37) % 70)}%` }} className="flex-1 rounded-t bg-primary-soft" />
            ))}
          </div>
        </div>
        <div className={`${card} p-5 sm:p-6`}>
          <SkeletonLine className="h-5 w-32" />
          <SkeletonLine soft className="mt-1 h-3 w-3/4" />
          <div className="mt-3 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-start gap-3">
                <SkeletonLine className="mt-0.5 h-4 w-5" />
                <div className="flex-1 space-y-1.5">
                  <SkeletonLine className="h-3.5 w-3/5" />
                  <SkeletonLine soft className="h-3 w-2/5" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ------------------------------------------------------------------ page */

export default function OrgDashboardPage() {
  const [view, setView] = useState<OrgProfileView | null>(null);
  const [error, setError] = useState<OrgProfileError | null>(null);
  const [figures, setFigures] = useState<OrgDashboard | null>(null);
  const [figuresError, setFiguresError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [preview, setPreview] = useState(false);
  const [activity, setActivity] = useState<NotificationItem[]>([]);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set());
  const inFlight = useRef(false);

  const loadFigures = useCallback(() => {
    setFiguresError(null);
    setFigures(null);
    getOrgDashboard()
      .then((data) => {
        setFigures(data);
        setUpdatedAt(new Date());
      })
      .catch((e: unknown) =>
        setFiguresError(displayMessage(e, 'Something went wrong. Please try again.')),
      );
  }, []);

  /** A live re-read: keeps the current figures on screen until the new ones arrive. */
  const refreshFigures = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    getOrgDashboard()
      .then((data) => {
        setFigures(data);
        setFiguresError(null);
        setUpdatedAt(new Date());
      })
      .catch(() => {
        // Keep showing the last good figures; the next push or poll retries.
      })
      .finally(() => {
        inFlight.current = false;
      });
  }, []);

  const onNotification = useCallback((item: NotificationItem) => {
    setActivity((current) => (current.some((n) => n.id === item.id) ? current : [item, ...current].slice(0, 8)));
    setFreshIds((current) => new Set(current).add(item.id));
    // The highlight fades after a few seconds.
    setTimeout(() => {
      setFreshIds((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
    }, 6000);
  }, []);

  const liveStatus = useDashboardLive({
    enabled: view !== null && !preview,
    onChange: refreshFigures,
    onNotification,
  });

  useEffect(() => {
    let cancelled = false;
    const sample = orgPreview(window.location.search);
    if (sample) {
      setPreview(true);
      setView(sample);
      setFigures(orgDashboardPreview(window.location.search));
      setActivityLoading(false);
      return;
    }
    loadFigures();
    fetchNotifications()
      .then((data) => {
        if (!cancelled) setActivity(data.items.slice(0, 8));
      })
      .catch(() => {
        if (!cancelled) setActivityError('Activity could not be loaded.');
      })
      .finally(() => {
        if (!cancelled) setActivityLoading(false);
      });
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
              {displayMessage(error)}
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

  const shell = (children: React.ReactNode) => <OrgShell>{children}</OrgShell>;

  if (!view) return shell(<OrgWorkspaceSkeleton label="Loading your dashboard…" />);

  const status = orgStatus(view.status);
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
        <div className="flex flex-col items-end gap-1.5 text-right">
          {preview ? (
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Preview · sample data</span>
          ) : (
            <LiveBadge status={liveStatus} />
          )}
          {updatedAt && !preview ? (
            <p className="text-xs text-slate-500">
              Updated <time dateTime={updatedAt.toISOString()}>{updatedAt.toLocaleTimeString('en-IN')}</time>
            </p>
          ) : null}
          {figures ? (
            <p className="text-xs text-slate-500">
              <span className="font-semibold text-slate-900">{figures.viewer.name}</span> · Admin
              {figures.viewer.designation ? ` · ${figures.viewer.designation}` : ''}
            </p>
          ) : null}
        </div>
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {isInstitution ? (
              // Institutions cannot be followed: confirmed students are what counts.
              <KpiTile
                label="Students"
                value={figures.associations ? figures.associations.active : null}
                help={
                  figures.associations
                    ? `${formatNumber(figures.associations.pending)} waiting for an answer${
                        figures.people ? ` · ${formatNumber(figures.people.current + figures.people.past)} linked from profiles` : ''
                      }`
                    : undefined
                }
              />
            ) : (
              <KpiTile
                label="Followers"
                value={figures.followers}
                current={figures.followers === null ? undefined : figures.week.current.follows}
                previous={figures.followers === null ? undefined : figures.week.previous.follows}
              />
            )}
            <KpiTile
              label="Interactions"
              value={figures.engagement.likes + figures.engagement.comments + figures.engagement.reshares}
              current={figures.week.current.likes + figures.week.current.comments + figures.week.current.reshares}
              previous={figures.week.previous.likes + figures.week.previous.comments + figures.week.previous.reshares}
            />
            <KpiTile
              label="Published posts"
              value={figures.posts.published}
              current={figures.week.current.posts}
              previous={figures.week.previous.posts}
              help={`${formatNumber(figures.posts.drafts)} ${figures.posts.drafts === 1 ? 'draft' : 'drafts'} waiting`}
            />
            <KpiTile
              label="Applications"
              value={figures.applications.total}
              current={figures.week.current.applications}
              previous={figures.week.previous.applications}
              help={`${formatNumber(figures.applications.pending)} waiting for your review`}
            />
            {isInstitution ? (
              <SummaryCard
                label="Verification"
                value={status.label}
                help={view.verified ? 'Work email domain verified.' : 'Domain not verified yet.'}
              />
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
          {figures ? <EngagementTrend trend={figures.trend} /> : null}
          {figures ? <TopPosts posts={figures.topPosts} /> : null}
          {!figures && !figuresError ? <TrendAndTopSkeleton /> : null}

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
              Page history
            </h2>
            {!figures ? (
              figuresError ? (
                <p className="mt-2 text-sm text-slate-500">Not loaded.</p>
              ) : (
                <RowsSkeleton label="Loading recent activity…" />
              )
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
              figuresError ? (
                <p className="mt-2 text-sm text-slate-500">Not loaded.</p>
              ) : (
                <RowsSkeleton label="Loading your posts…" />
              )
            ) : figures.recentPosts.length > 0 ? (
              <ul className="mt-2 divide-y divide-slate-100">
                {figures.recentPosts.map((post) => (
                  <PostRow key={post.id} post={post} />
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                No posts yet. Openings, challenges and updates your {isInstitution ? 'institution' : 'organisation'}{' '}
                publishes will appear here with their likes, reviews and reshares.
              </p>
            )}
          </section>

          {/* Institutions: Courses offered, Patent statistics and Projects. */}
          {isInstitution && !preview ? <InstitutionSections /> : null}
        </div>

        <div className="space-y-6">
          {preview ? null : (
            <LiveActivity items={activity} freshIds={freshIds} loading={activityLoading} error={activityError} />
          )}

          {/* Quick actions: only what works today. */}
          <section className={`${card} p-5`} aria-labelledby="dash-actions">
            <h2 id="dash-actions" className={sectionTitle}>
              Quick actions
            </h2>
            <div className="mt-3 flex flex-col gap-2">
              <Link
                href="/create"
                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 hover:bg-indigo-700 ${focus}`}
              >
                Create post
              </Link>
              <Link
                href="/org/profile-setup"
                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${focus}`}
              >
                Edit profile
              </Link>
              {isInstitution ? (
                <>
                  <Link href="/org/applications" className={secondaryAction}>
                    Review applications
                    {figures && figures.applications.pending > 0 ? ` (${formatNumber(figures.applications.pending)})` : ''}
                  </Link>
                  <Link href="/org/departments" className={secondaryAction}>
                    Departments &amp; courses
                  </Link>
                  <Link href="/org/students" className={secondaryAction}>
                    Students
                    {figures?.associations && figures.associations.pending > 0
                      ? ` (${formatNumber(figures.associations.pending)} waiting)`
                      : ''}
                  </Link>
                </>
              ) : null}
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
                  {formatNumber(figures.engagement.likes)} likes · {formatNumber(figures.engagement.comments)} reviews ·{' '}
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
