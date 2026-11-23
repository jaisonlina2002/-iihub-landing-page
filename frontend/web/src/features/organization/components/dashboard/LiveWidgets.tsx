'use client';

import Link from 'next/link';
import { useId, useState, type KeyboardEvent, type MouseEvent } from 'react';

import type { NotificationItem } from '@/features/notification/api/notifications';
import type { OrgDashboardTopPost, OrgDashboardTrendDay } from '@/features/organization/api/orgProfile';
import type { LiveStatus } from '@/features/organization/useDashboardLive';
import { postTypeLabel } from '@/features/post/types';
import { SkeletonLine, SkeletonRegion } from '@/shared/ui/Skeleton';

/**
 * The live parts of the organisation dashboard. Every number shown here comes
 * from GET /api/org/dashboard or GET /api/notifications - nothing is computed
 * on the client except sums and differences of those figures.
 */

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const formatNumber = (n: number) => n.toLocaleString('en-IN');

/* ------------------------------------------------------------- live badge */

export function LiveBadge({ status }: { status: LiveStatus }) {
  const label =
    status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting…' : 'Reconnecting · updating every 30s';
  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"
    >
      <span className="relative flex h-2 w-2" aria-hidden="true">
        {status === 'live' ? (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:animate-none" />
        ) : null}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${status === 'live' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
      </span>
      {label}
    </span>
  );
}

/* ------------------------------------------------------------- KPI tiles */

/** "+6 vs last 7 days" / "−2 …" / "No change …". A delta is a fact, not a verdict, so it wears text colours. */
export function deltaText(current: number, previous: number): string {
  const diff = current - previous;
  if (diff === 0) return 'No change vs previous 7 days';
  const sign = diff > 0 ? '+' : '−';
  return `${sign}${formatNumber(Math.abs(diff))} vs previous 7 days`;
}

export function KpiTile({
  label,
  value,
  current,
  previous,
  help,
}: {
  label: string;
  value: number | null;
  current?: number;
  previous?: number;
  help?: string;
}) {
  const hasDelta = typeof current === 'number' && typeof previous === 'number';
  const up = hasDelta && (current as number) > (previous as number);
  const down = hasDelta && (current as number) < (previous as number);
  return (
    <div className={`${card} p-5`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      {value === null ? (
        <p className="mt-2 text-sm font-semibold text-slate-500">Not available</p>
      ) : (
        <p className="font-heading mt-2 text-3xl font-extrabold tabular-nums text-slate-900">{formatNumber(value)}</p>
      )}
      {hasDelta ? (
        <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
          <span aria-hidden="true" className="font-bold">
            {up ? '↑' : down ? '↓' : '→'}
          </span>
          <span>
            {formatNumber(current as number)} new this week · {deltaText(current as number, previous as number)}
          </span>
        </p>
      ) : null}
      {help ? <p className="mt-1 text-xs text-slate-600">{help}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------- trend chart */

const CHART_W = 600;
const CHART_H = 160;
const PAD_TOP = 12;
const PAD_BOTTOM = 22;
const PAD_LEFT = 28;
const GAP = 2;

const interactions = (d: OrgDashboardTrendDay) => d.likes + d.comments + d.reshares;

function dayLabel(day: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });
}

/** A bar with 4px-rounded top corners, square on the baseline. */
function barPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

/**
 * New interactions (likes + reviews + reshares) per day, last 30 days. One
 * series, so no legend box: the heading names it. Hover or arrow keys show a
 * day's breakdown; a table view carries the same numbers for screen readers.
 */
export function EngagementTrend({ trend }: { trend: OrgDashboardTrendDay[] }) {
  const titleId = useId();
  const [active, setActive] = useState<number | null>(null);
  const total = trend.reduce((sum, d) => sum + interactions(d), 0);
  const max = Math.max(1, ...trend.map(interactions));
  // A round top for the scale, so the gridline labels are tidy.
  const top = max <= 5 ? 5 : Math.ceil(max / 5) * 5;
  const plotW = CHART_W - PAD_LEFT;
  const plotH = CHART_H - PAD_TOP - PAD_BOTTOM;
  const slot = plotW / Math.max(trend.length, 1);
  const barW = Math.max(2, slot - GAP);
  const yOf = (v: number) => PAD_TOP + plotH - (v / top) * plotH;

  const pick = (event: MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * CHART_W - PAD_LEFT;
    const i = Math.floor(x / slot);
    setActive(i >= 0 && i < trend.length ? i : null);
  };
  const keys = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      setActive((i) => Math.min(trend.length - 1, Math.max(0, (i ?? trend.length - 1) + (i === null ? 0 : step))));
    } else if (event.key === 'Escape') {
      setActive(null);
    }
  };

  const day = active !== null ? trend[active] : null;

  return (
    <section className={`${card} p-5 sm:p-6`} aria-labelledby={titleId}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={titleId} className="font-heading text-lg font-bold text-slate-900">
          Interactions, last 30 days
        </h2>
        <p className="text-sm text-slate-600">
          <span className="font-semibold tabular-nums text-slate-900">{formatNumber(total)}</span> likes, reviews and reshares
        </p>
      </div>

      {total === 0 ? (
        <p className="mt-3 text-sm text-slate-600">
          No interactions in the last 30 days yet. When people like, review or reshare your posts, each day shows up here
          as it happens.
        </p>
      ) : (
        <div className="relative mt-3">
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className={`h-44 w-full rounded-md text-indigo-600 ${focus}`}
            role="img"
            aria-label={`Bar chart: ${formatNumber(total)} interactions over the last 30 days. Use the left and right arrow keys to read each day.`}
            tabIndex={0}
            onMouseMove={pick}
            onMouseLeave={() => setActive(null)}
            onKeyDown={keys}
            onBlur={() => setActive(null)}
            preserveAspectRatio="none"
          >
            {/* Recessive gridlines at 0, half and top. */}
            {[0, top / 2, top].map((v) => (
              <g key={v}>
                <line x1={PAD_LEFT} x2={CHART_W} y1={yOf(v)} y2={yOf(v)} stroke="#e2e8f0" strokeWidth={1} />
                <text x={PAD_LEFT - 6} y={yOf(v) + 3} textAnchor="end" fontSize={10} fill="#64748b">
                  {formatNumber(v)}
                </text>
              </g>
            ))}
            {trend.map((d, i) => {
              const v = interactions(d);
              const x = PAD_LEFT + i * slot + GAP / 2;
              const h = (v / top) * plotH;
              return v > 0 ? (
                <path
                  key={d.day}
                  d={barPath(x, yOf(v), barW, h)}
                  fill="currentColor"
                  opacity={active === null || active === i ? 1 : 0.45}
                />
              ) : null;
            })}
            {active !== null ? (
              <rect
                x={PAD_LEFT + active * slot}
                y={PAD_TOP}
                width={slot}
                height={plotH}
                fill="none"
                stroke="#94a3b8"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ) : null}
            {/* First, middle and last day on the axis. */}
            {[0, Math.floor(trend.length / 2), trend.length - 1].map((i) =>
              trend[i] ? (
                <text
                  key={i}
                  x={PAD_LEFT + i * slot + slot / 2}
                  y={CHART_H - 6}
                  textAnchor={i === 0 ? 'start' : i === trend.length - 1 ? 'end' : 'middle'}
                  fontSize={10}
                  fill="#64748b"
                >
                  {i === trend.length - 1 ? 'Today' : dayLabel(trend[i].day)}
                </text>
              ) : null,
            )}
          </svg>

          {day ? (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-10 w-48 rounded-lg border border-slate-200 bg-white p-2.5 text-xs shadow-lg"
              style={{
                left: `clamp(0px, calc(${((PAD_LEFT + (active as number) * slot + slot / 2) / CHART_W) * 100}% - 96px), calc(100% - 192px))`,
              }}
            >
              <p className="font-semibold text-slate-900">{dayLabel(day.day, { weekday: 'short', day: 'numeric', month: 'short' })}</p>
              <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-slate-600">
                <dt>Likes</dt>
                <dd className="text-right tabular-nums text-slate-900">{formatNumber(day.likes)}</dd>
                <dt>Reviews</dt>
                <dd className="text-right tabular-nums text-slate-900">{formatNumber(day.comments)}</dd>
                <dt>Reshares</dt>
                <dd className="text-right tabular-nums text-slate-900">{formatNumber(day.reshares)}</dd>
                <dt>New followers</dt>
                <dd className="text-right tabular-nums text-slate-900">{formatNumber(day.follows)}</dd>
              </dl>
            </div>
          ) : null}

          <details className="mt-2 text-sm">
            <summary className={`cursor-pointer text-xs font-semibold text-slate-600 hover:text-slate-900 ${focus}`}>
              Show as a table
            </summary>
            <div className="mt-2 max-h-64 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500">
                  <tr>
                    <th scope="col" className="py-1 font-semibold">Day</th>
                    <th scope="col" className="py-1 text-right font-semibold">Likes</th>
                    <th scope="col" className="py-1 text-right font-semibold">Reviews</th>
                    <th scope="col" className="py-1 text-right font-semibold">Reshares</th>
                    <th scope="col" className="py-1 text-right font-semibold">New followers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums text-slate-800">
                  {[...trend].reverse().map((d) => (
                    <tr key={d.day}>
                      <th scope="row" className="py-1 font-normal">{dayLabel(d.day)}</th>
                      <td className="py-1 text-right">{d.likes}</td>
                      <td className="py-1 text-right">{d.comments}</td>
                      <td className="py-1 text-right">{d.reshares}</td>
                      <td className="py-1 text-right">{d.follows}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------- top posts */

export function TopPosts({ posts }: { posts: OrgDashboardTopPost[] }) {
  const titleId = useId();
  const best = Math.max(1, ...posts.map((p) => p.score));
  return (
    <section className={`${card} p-5 sm:p-6`} aria-labelledby={titleId}>
      <h2 id={titleId} className="font-heading text-lg font-bold text-slate-900">
        Top posts
      </h2>
      <p className="mt-0.5 text-xs text-slate-500">Your recent published posts ranked by interactions. A review or reshare counts more than a like.</p>
      {posts.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">
          No interactions on your published posts yet. Once people engage, your best posts are ranked here.
        </p>
      ) : (
        <ol className="mt-3 space-y-3">
          {posts.map((post, index) => (
            <li key={post.id} className="flex items-start gap-3">
              <span className="font-heading mt-0.5 w-5 shrink-0 text-sm font-extrabold text-muted">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <Link href={`/post/${post.id}`} className={`break-words text-sm font-semibold text-slate-900 hover:underline ${focus}`}>
                  {post.title?.trim() || 'Untitled post'}
                </Link>
                <p className="mt-0.5 text-xs text-slate-500">
                  {postTypeLabel(post.postType)} · {formatNumber(post.likes)} likes · {formatNumber(post.comments)} reviews ·{' '}
                  {formatNumber(post.reshares)} reshares
                </p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                  <div className="h-full rounded-full bg-indigo-600" style={{ width: `${Math.max(4, (post.score / best) * 100)}%` }} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/* ------------------------------------------------------------- live activity */

export function timeAgo(iso: string, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

function itemHref(item: NotificationItem): string | null {
  if (item.entityType === 'post' && item.entityId) return `/post/${item.entityId}`;
  return null;
}

/**
 * The admin's newest notifications, with new ones arriving live (no reload).
 * Seeded once from GET /api/notifications; afterwards the socket's
 * `notification:new` payload is prepended, so a burst never re-fetches the
 * rate-limited list.
 */
export function LiveActivity({
  items,
  freshIds,
  loading,
  error,
}: {
  items: NotificationItem[];
  freshIds: ReadonlySet<string>;
  loading: boolean;
  error: string | null;
}) {
  const titleId = useId();
  return (
    <section className={`${card} p-5 sm:p-6`} aria-labelledby={titleId}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={titleId} className="font-heading text-lg font-bold text-slate-900">
          Live activity
        </h2>
        <Link href="/notifications" className={`text-xs font-semibold text-indigo-700 hover:underline ${focus}`}>
          See all
        </Link>
      </div>
      {loading ? (
        <SkeletonRegion label="Loading live activity…" testId="live-activity-skeleton" className="mt-2">
          <ul className="divide-y divide-slate-100">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="space-y-1.5 py-2.5">
                <SkeletonLine className="h-3.5 w-4/5" />
                <SkeletonLine soft className="h-3 w-1/4" />
              </li>
            ))}
          </ul>
        </SkeletonRegion>
      ) : error ? (
        <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>
      ) : items.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">
          Nothing yet. Likes, reviews and new followers appear here the moment they happen.
        </p>
      ) : (
        <ol className="mt-2 divide-y divide-slate-100" aria-live="polite" aria-relevant="additions">
          {items.map((item) => {
            const href = itemHref(item);
            const who = item.actor?.fullName;
            const text = (
              <>
                {who ? <span className="font-semibold text-slate-900">{who}</span> : null}
                {who ? ' · ' : null}
                {item.title}
              </>
            );
            return (
              <li
                key={item.id}
                className={`py-2.5 text-sm transition-colors duration-700 ${freshIds.has(item.id) ? 'bg-indigo-50/70' : ''}`}
              >
                <p className="break-words text-slate-800">
                  {href ? (
                    <Link href={href} className={`hover:underline ${focus}`}>
                      {text}
                    </Link>
                  ) : (
                    text
                  )}
                </p>
                {item.body ? <p className="mt-0.5 line-clamp-1 text-xs text-slate-600">{item.body}</p> : null}
                <p className="mt-0.5 text-xs text-slate-500">
                  {freshIds.has(item.id) ? <span className="mr-1 font-semibold text-indigo-700">New</span> : null}
                  <time dateTime={item.createdAt}>{timeAgo(item.createdAt)}</time>
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
