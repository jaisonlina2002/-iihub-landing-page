'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Mail } from 'lucide-react';

import { fetchAlertHistory, listAlerts, type AlertList, type AlertMatchItem } from '@/features/notification/api/alerts';
import { getErrorMessage } from '@/shared/api-client/client';
import { postTypeLabel } from '@/features/post/types';
import { formatDate } from '@/shared/utils/preferences';
import { SkeletonLine, SkeletonRegion } from '@/shared/ui/Skeleton';

interface HistoryState {
  items: AlertMatchItem[];
  next: string | null;
  loading: boolean;
  error: string | null;
  done: boolean;
}
const EMPTY: HistoryState = { items: [], next: null, loading: false, error: null, done: false };

/** Where a match reached the person: their notifications, and the email digest when the alert uses it. */
function Delivered({ item }: { item: AlertMatchItem }) {
  const parts = [
    item.inBell ? 'In your notifications' : null,
    item.alert.email ? (item.emailed ? 'Sent by email' : 'Waiting for your next email digest') : null,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
      {item.inBell ? <Bell className="h-3 w-3" aria-hidden="true" /> : <Mail className="h-3 w-3" aria-hidden="true" />}
      {parts.join(' · ')}
    </span>
  );
}

/**
 * Every post that matched the person's alerts, newest first, with a filter for one alert and a
 * "Show more" that follows the server's cursor. Nothing is hidden because it was emailed or because
 * it left the digest. Each row opens the original post.
 */
export default function AlertMatches({ ruleId, onRuleChange, onNavigate }: { ruleId: string; onRuleChange: (ruleId: string) => void; onNavigate?: () => void }) {
  const [alerts, setAlerts] = useState<AlertList | null>(null);
  const [state, setState] = useState<HistoryState>(EMPTY);
  const seq = useRef(0);

  useEffect(() => {
    listAlerts()
      .then(setAlerts)
      .catch(() => setAlerts(null));
  }, []);

  const load = useCallback(
    async (cursor: string | null) => {
      const mine = ++seq.current;
      setState((prev) => ({ ...(cursor ? prev : EMPTY), loading: true, error: null }));
      try {
        const page = await fetchAlertHistory({ ruleId: ruleId || undefined, cursor });
        if (mine !== seq.current) return;
        setState((prev) => ({
          items: cursor ? [...prev.items, ...page.items] : page.items,
          next: page.nextCursor,
          loading: false,
          error: null,
          done: true,
        }));
      } catch (cause) {
        if (mine !== seq.current) return;
        setState((prev) => ({ ...prev, loading: false, error: getErrorMessage(cause), done: true }));
      }
    },
    [ruleId],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  const selected = alerts?.items.find((a) => a.id === ruleId) ?? null;

  return (
    <section aria-label="Matching posts" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-heading text-base font-bold text-ink">{selected ? `Matches for “${selected.name}”` : 'All matching posts'}</h3>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Show
          <select
            aria-label="Filter by alert"
            value={ruleId}
            onChange={(e) => onRuleChange(e.target.value)}
            className="h-10 max-w-[12rem] rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
          >
            <option value="">All alerts</option>
            {(alerts?.items ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {state.error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {state.error}
        </p>
      ) : null}

      {state.done && !state.error && state.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong p-8 text-center text-sm text-slate-600">
          <p>No matches yet.</p>
          <p className="mt-1 text-xs text-slate-500">Alerts only look at posts published after you save them. Matches show up here as soon as they are found.</p>
        </div>
      ) : null}

      {state.items.length > 0 ? (
        <ul className="divide-y divide-[#e3e9f8] overflow-hidden rounded-2xl border border-[#e3e9f8]">
          {state.items.map((item) => (
            <li key={item.id}>
              <Link href={`/post/${item.post.id}`} onClick={onNavigate} className="block px-4 py-3.5 hover:bg-[#f8faff]">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-muted">
                  <span className="rounded-full bg-primary-soft px-2 py-0.5 font-semibold text-primary">{postTypeLabel(item.post.postType)}</span>
                  <span>by {item.post.by}</span>
                  {item.post.publishedAt ? <span>· published {formatDate(item.post.publishedAt)}</span> : null}
                </p>
                <p className="mt-1.5 break-words font-semibold text-ink">{item.post.title ?? 'Untitled post'}</p>
                {item.post.excerpt ? <p className="mt-1 line-clamp-2 text-sm leading-6 text-[#464555]">{item.post.excerpt}</p> : null}
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="max-w-full truncate rounded-full bg-[#eef2ff] px-2 py-0.5 text-xs font-bold text-primary">Alert: {item.alert.name}</span>
                  <span className="text-xs text-slate-500">Matched {formatDate(item.matchedAt)}</span>
                  <Delivered item={item} />
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {state.loading ? (
        <SkeletonRegion label="Loading alert matches…" testId="alert-matches-skeleton">
          <ul className="space-y-3">
            {[0, 1, 2].map((i) => (
              <li key={i} className="space-y-2 rounded-2xl border border-line-strong bg-white p-4">
                <SkeletonLine soft className="h-3 w-1/3" />
                <SkeletonLine className="h-4 w-3/5" />
                <SkeletonLine soft className="h-3.5 w-full" />
                <SkeletonLine soft className="h-5 w-28 rounded-full" />
              </li>
            ))}
          </ul>
        </SkeletonRegion>
      ) : null}
      {state.next && !state.loading ? (
        <div className="text-center">
          <button
            type="button"
            onClick={() => void load(state.next)}
            className="min-h-[36px] cursor-pointer rounded-full border border-line-strong bg-white px-5 text-[13px] font-semibold text-[#2b3a55] hover:bg-[#f4f7ff]"
          >
            Show more
          </button>
        </div>
      ) : null}
    </section>
  );
}
