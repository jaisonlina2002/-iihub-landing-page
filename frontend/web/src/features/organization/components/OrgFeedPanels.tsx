'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { LiveBadge } from '@/features/organization/components/dashboard/LiveWidgets';
import { getOrgDashboard, type OrgDashboard } from '@/features/organization/api/orgProfile';
import { useDashboardLive } from '@/features/organization/useDashboardLive';

const card = 'rounded-2xl border border-[#c3ceec] bg-white p-5 shadow-card';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]';
const formatNumber = (n: number) => n.toLocaleString('en-IN');

function Row({ label, value, previous }: { label: string; value: number; previous: number }) {
  const diff = value - previous;
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-sm text-[#464555]">{label}</dt>
      <dd className="text-right">
        <span className="font-heading text-lg font-bold tabular-nums text-[#0b1c30]">{formatNumber(value)}</span>
        <span className="ml-1.5 text-xs text-[#565e74]">
          {diff === 0 ? 'same as last week' : `${diff > 0 ? '+' : '−'}${formatNumber(Math.abs(diff))} vs last week`}
        </span>
      </dd>
    </div>
  );
}

/**
 * "This week" on the organisation's home feed: new followers, interactions
 * and applications over the last 7 days against the 7 before, from the same
 * GET /api/org/dashboard the dashboard reads, refreshed live by the same
 * push. A short summary with a way into the full dashboard.
 */
export function OrgThisWeekCard() {
  const [figures, setFigures] = useState<OrgDashboard | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    getOrgDashboard()
      .then((data) => {
        setFigures(data);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => load(), [load]);
  const status = useDashboardLive({ enabled: true, onChange: load });

  const week = figures?.week;
  const interactions = (w: OrgDashboard['week']['current']) => w.likes + w.comments + w.reshares;

  return (
    <section className={card} aria-labelledby="org-this-week">
      <div className="flex items-center justify-between gap-2">
        <h2 id="org-this-week" className="font-heading text-[15px] font-bold text-[#0b1c30]">
          This week
        </h2>
        <LiveBadge status={status} />
      </div>
      {failed && !figures ? (
        <p role="alert" className="mt-2 text-sm text-rose-700">This week&apos;s figures could not be loaded.</p>
      ) : !week ? (
        <p className="mt-2 text-sm text-[#565e74]">Loading…</p>
      ) : (
        <dl className="mt-2 divide-y divide-[#eef2ff]">
          {figures?.followers !== null ? (
            <Row label="New followers" value={week.current.follows} previous={week.previous.follows} />
          ) : null}
          <Row label="Interactions" value={interactions(week.current)} previous={interactions(week.previous)} />
          <Row label="Applications" value={week.current.applications} previous={week.previous.applications} />
        </dl>
      )}
      {figures && figures.applications.pending > 0 ? (
        <Link
          href="/org/applications"
          className={`mt-3 flex items-center justify-between rounded-xl bg-[#fff7ed] px-3 py-2 text-sm font-semibold text-[#9a3412] hover:bg-[#ffedd5] ${focus}`}
        >
          <span>
            {formatNumber(figures.applications.pending)} {figures.applications.pending === 1 ? 'application' : 'applications'} to review
          </span>
          <span aria-hidden="true">&rarr;</span>
        </Link>
      ) : null}
      <Link href="/org/dashboard" className={`mt-3 inline-block text-sm font-semibold text-[#3525cd] hover:underline ${focus}`}>
        Open dashboard
      </Link>
    </section>
  );
}

/** "Invite your team": the invite screens are a labelled preview until the backend exists. */
export function InviteTeamCard() {
  return (
    <section className={card} aria-labelledby="org-invite-team">
      <div className="flex items-center justify-between gap-2">
        <h2 id="org-invite-team" className="font-heading text-[15px] font-bold text-[#0b1c30]">
          Invite your team
        </h2>
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-800">
          Preview
        </span>
      </div>
      <p className="mt-1 text-sm text-[#464555]">
        Add colleagues to help run your page. Invitations are not emailed yet.
      </p>
      <Link href="/org/team/invite" className={`mt-3 inline-block text-sm font-semibold text-[#3525cd] hover:underline ${focus}`}>
        Invite people
      </Link>
    </section>
  );
}
