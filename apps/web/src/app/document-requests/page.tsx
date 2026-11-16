'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import AppShell from '@/components/app/AppShell';
import { ListSkeleton } from '@/components/app/PageSkeletons';
import { getErrorMessage } from '@/lib/api/client';
import {
  decideAccessRequest,
  fetchAccessInbox,
  type AccessDecision,
  type AccessRequestStatus,
  type InboxItem,
} from '@/lib/api/document-access';
import { formatDateTime } from '@/lib/preferences';

const TABS: { status: AccessRequestStatus; label: string; empty: string }[] = [
  { status: 'pending', label: 'Waiting', empty: 'No one is waiting for a file.' },
  { status: 'approved', label: 'Approved', empty: 'You have not approved anyone yet.' },
  { status: 'rejected', label: 'Declined', empty: 'No declined requests.' },
  { status: 'revoked', label: 'Withdrawn', empty: 'No withdrawn access.' },
];

/** What the owner can do from each tab. */
const ACTIONS: Record<AccessRequestStatus, { decision: AccessDecision; label: string; tone: 'primary' | 'quiet' | 'danger' }[]> = {
  pending: [
    { decision: 'approve', label: 'Approve', tone: 'primary' },
    { decision: 'reject', label: 'Decline', tone: 'quiet' },
  ],
  approved: [{ decision: 'revoke', label: 'Withdraw access', tone: 'danger' }],
  rejected: [{ decision: 'approve', label: 'Approve', tone: 'primary' }],
  revoked: [{ decision: 'approve', label: 'Approve again', tone: 'primary' }],
};

const TONE = {
  primary: 'bg-[#3525cd] text-white hover:bg-[#4338CA]',
  quiet: 'bg-[#F1F5F9] text-[#0b1c30] hover:bg-[#E2E8F0]',
  danger: 'bg-rose-50 text-rose-700 hover:bg-rose-100',
} as const;

/**
 * File requests: readers asking for files the signed-in person (or a page
 * they administer) shares "on request". Newest first, 20 at a time.
 */
export default function DocumentRequestsPage() {
  const [tab, setTab] = useState<AccessRequestStatus>('pending');
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await fetchAccessInbox(tab);
      setItems(page.requests);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(getErrorMessage(err) || 'File requests could not be loaded.');
    }
  }, [tab]);

  useEffect(() => {
    setItems(null);
    setCursor(null);
    setNotice(null);
    void load();
  }, [load]);

  async function more() {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchAccessInbox(tab, cursor);
      setItems((current) => {
        const shown = new Set((current ?? []).map((i) => i.id));
        return [...(current ?? []), ...page.requests.filter((i) => !shown.has(i.id))];
      });
      setCursor(page.nextCursor);
    } catch (err) {
      setError(getErrorMessage(err) || 'More requests could not be loaded.');
    } finally {
      setLoadingMore(false);
    }
  }

  async function decide(item: InboxItem, decision: AccessDecision) {
    setBusy(item.id);
    setError(null);
    try {
      await decideAccessRequest(item.id, decision);
      // The row now belongs to another tab.
      setItems((current) => (current ?? []).filter((i) => i.id !== item.id));
      const who = item.requester.displayName;
      setNotice(
        decision === 'approve'
          ? `${who} can now download ${item.attachment.fileName}.`
          : decision === 'reject'
            ? `You declined ${who}'s request.`
            : `${who} can no longer download ${item.attachment.fileName}.`,
      );
    } catch (err) {
      setError(getErrorMessage(err) || 'That decision was not saved. Try again.');
    } finally {
      setBusy(null);
    }
  }

  const current = TABS.find((t) => t.status === tab)!;

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <section aria-labelledby="requests-heading" className="overflow-hidden rounded-2xl border border-[#c3ceec] bg-white shadow-card">
          <div className="space-y-1 border-b border-slate-100 px-5 py-4">
            <h1 id="requests-heading" className="text-lg font-bold text-[#0b1c30]">
              File requests
            </h1>
            <p className="text-[13px] leading-5 text-[#565e74]">
              People asking for files you share on request. Approving lets that person download the file for as long as you
              allow; each PDF they download carries their @username as a watermark. You can withdraw access at any time.
            </p>
          </div>

          <div role="tablist" aria-label="Request status" className="flex flex-wrap gap-1 border-b border-slate-100 px-4 py-2">
            {TABS.map((t) => (
              <button
                key={t.status}
                type="button"
                role="tab"
                aria-selected={tab === t.status}
                onClick={() => setTab(t.status)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                  tab === t.status ? 'bg-[#3525cd]/10 text-[#3525cd]' : 'text-[#565e74] hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div role="tabpanel" aria-label={current.label} className="px-5 py-4">
            {notice ? (
              <p role="status" className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
                {notice}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="mb-3 text-sm font-medium text-rose-700">
                {error}
              </p>
            ) : null}

            {items === null && !error ? (
              <ListSkeleton label="Loading file requests…" rows={3} avatar={40} action rowClassName="py-3.5" />
            ) : items && items.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#565e74]">{current.empty}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-slate-100">
                {(items ?? []).map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-3 py-3.5" data-testid={`request-${item.id}`}>
                    {item.requester.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.requester.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                    ) : (
                      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1E1B4B] text-xs font-bold text-white">
                        {item.requester.displayName.trim().slice(0, 2).toUpperCase() || '·'}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-[#0b1c30]">
                        {item.requester.username ? (
                          <Link href={`/profile/${encodeURIComponent(item.requester.username)}`} className="font-bold hover:underline">
                            {item.requester.displayName}
                          </Link>
                        ) : (
                          <strong>{item.requester.displayName}</strong>
                        )}{' '}
                        {item.requester.username ? <span className="text-[#565e74]">@{item.requester.username}</span> : null} asked for{' '}
                        <strong className="break-all">{item.attachment.fileName}</strong>
                      </p>
                      <p className="truncate text-xs text-[#565e74]">
                        on{' '}
                        <Link href={`/post/${item.post.id}`} className="font-semibold text-[#3525cd] hover:underline">
                          {item.post.title ?? 'your post'}
                        </Link>{' '}
                        · {formatDateTime(item.decidedAt ?? item.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {ACTIONS[item.status].map((action) => (
                        <button
                          key={action.decision}
                          type="button"
                          disabled={busy === item.id}
                          onClick={() => void decide(item, action.decision)}
                          className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${TONE[action.tone]}`}
                        >
                          {action.label}
                          <span className="sr-only">
                            {' '}
                            {item.requester.displayName}, {item.attachment.fileName}
                          </span>
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {cursor ? (
              <div className="pt-3 text-center">
                <button
                  type="button"
                  onClick={() => void more()}
                  disabled={loadingMore}
                  className="cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold text-[#3525cd] hover:bg-[#3525cd]/5 disabled:opacity-60"
                >
                  {loadingMore ? 'Loading…' : 'Show more'}
                </button>
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
