'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';

import AppShell from '@/shared/layout/AppShell';
import { ListSkeleton } from '@/shared/layout/PageSkeletons';
import { notificationPresentation } from '@/features/notification/components/notification-config';
import NotificationContent from '@/features/notification/components/NotificationContent';
import NotificationGroupRow from '@/features/notification/components/NotificationGroupRow';
import { groupNotifications } from '@/features/notification/group';
import { useNotificationsSocket } from '@/features/notification/useNotificationsSocket';
import {
  clearAllNotifications,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  removeNotification,
  type NotificationItem,
  type NotificationsResponse,
} from '@/features/notification/api/notifications';

function timeAgo(value: string) {
  const date = new Date(value);
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString();
}

export default function NotificationsPage() {
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [loadingMore, setLoadingMore] = useState(false);
  const [data, setData] = useState<NotificationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchNotifications(tab === 'unread'));
    } catch {
      setError('Notifications could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  // A new tab starts from skeletons, not from the other tab's rows.
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  // Live updates (M2-6-04 item 2): what arrived since the list was read goes on top.
  // The newest page is read again and only rows not already shown are added, so a
  // repeated event or a poll never duplicates a row, and the paging cursor (which
  // points at older rows) stays valid.
  const mergeNewest = useCallback(async () => {
    try {
      const newest = await fetchNotifications(tab === 'unread');
      setData((current) => {
        if (!current) return current;
        const shown = new Set(current.items.map((item) => item.id));
        const fresh = newest.items.filter((item) => !shown.has(item.id));
        return { ...current, unreadCount: newest.unreadCount, items: [...fresh, ...current.items] };
      });
    } catch {
      // The next event or poll tries again.
    }
  }, [tab]);
  const [socketUp, setSocketUp] = useState(false);
  const onNew = useCallback(() => void mergeNewest(), [mergeNewest]);
  const onCount = useCallback(
    (count: number) => setData((current) => (current ? { ...current, unreadCount: count } : current)),
    [],
  );
  useNotificationsSocket({ onNew, onCount, onStatus: setSocketUp });
  // The fallback while the socket is down: look again every 15 seconds, as the bell does.
  useEffect(() => {
    if (socketUp) return;
    const timer = window.setInterval(() => void mergeNewest(), 15_000);
    return () => window.clearInterval(timer);
  }, [socketUp, mergeNewest]);

  const loadMore = async () => {
    if (!data?.nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await fetchNotifications(tab === 'unread', data.nextCursor);
      setData((current) =>
        current ? { ...next, items: [...current.items, ...next.items] } : next,
      );
    } catch {
      setError('More notifications could not be loaded.');
    } finally {
      setLoadingMore(false);
    }
  };

  const openNotification = async (notification: NotificationItem) => {
    if (!notification.isRead) {
      try {
        await markNotificationRead(notification.id);
        setData((current) =>
          current
            ? {
                ...current,
                unreadCount: Math.max(0, current.unreadCount - 1),
                items: current.items.map((item) =>
                  item.id === notification.id ? { ...item, isRead: true } : item,
                ),
              }
            : current,
        );
      } catch {
        // Keep the list state unchanged if the request fails.
      }
    }
    window.location.assign(notificationPresentation(notification).href);
  };

  const markAllRead = async () => {
    try {
      await markAllNotificationsRead();
      await load();
    } catch {
      setError('Notifications could not be marked as read.');
    }
  };

  const removeOne = async (notification: NotificationItem) => {
    try {
      await removeNotification(notification.id);
      setData((current) =>
        current
          ? {
              ...current,
              unreadCount: notification.isRead ? current.unreadCount : Math.max(0, current.unreadCount - 1),
              items: current.items.filter((item) => item.id !== notification.id),
            }
          : current,
      );
    } catch {
      setError('That notification could not be removed.');
    }
  };

  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const clearAll = async () => {
    setClearing(true);
    try {
      await clearAllNotifications();
      setData((current) => (current ? { ...current, unreadCount: 0, items: [], nextCursor: null } : current));
      setConfirmClear(false);
    } catch {
      setError('Notifications could not be cleared.');
    } finally {
      setClearing(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <section aria-labelledby="notifications-heading" className="overflow-hidden rounded-2xl border border-line-strong bg-white shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h1 id="notifications-heading" className="text-xl font-black text-ink">
                Notifications
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                {data?.unreadCount ?? 0} unread
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(data?.unreadCount ?? 0) > 0 ? (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="min-h-[40px] cursor-pointer rounded-xl bg-primary px-4 text-sm font-bold text-white transition-colors hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Mark all read
                </button>
              ) : null}
              {data && data.items.length > 0 && !confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="min-h-[40px] cursor-pointer rounded-xl border border-line-strong bg-white px-4 text-sm font-bold text-ink transition-colors hover:border-danger/40 hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Clear all
                </button>
              ) : null}
            </div>
          </div>

          {confirmClear ? (
            <div role="alertdialog" aria-label="Clear all notifications" className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-danger-soft px-5 py-3">
              <p className="text-sm font-semibold text-danger">Clear all notifications? This removes them from your list.</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  disabled={clearing}
                  className="min-h-[36px] cursor-pointer rounded-lg px-3 text-sm font-semibold text-ink hover:underline"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={() => void clearAll()}
                  disabled={clearing}
                  className="min-h-[36px] cursor-pointer rounded-lg bg-danger px-4 text-sm font-bold text-white hover:bg-danger/90 disabled:opacity-60"
                >
                  {clearing ? 'Clearing…' : 'Clear'}
                </button>
              </div>
            </div>
          ) : null}

          <div role="tablist" aria-label="Notification filters" className="flex items-end gap-1 border-b border-slate-100 px-5">
            {([
              ['all', 'All'],
              ['unread', 'Unread'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={`relative min-h-[44px] cursor-pointer px-3 pt-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  tab === value ? 'text-primary' : 'text-slate-500 hover:text-primary'
                }`}
              >
                {label}
                {tab === value ? (
                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" />
                ) : null}
              </button>
            ))}
          </div>

          {error ? (
            <div role="alert" className="m-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              <p>{error}</p>
              {data ? null : (
                <button
                  type="button"
                  onClick={() => void load()}
                  className="mt-1 min-h-[36px] cursor-pointer font-semibold underline"
                >
                  Try again
                </button>
              )}
            </div>
          ) : loading && !data ? (
            <ListSkeleton label="Loading notifications…" rows={5} lines={2} rowClassName="px-5 py-4" />
          ) : !data || data.items.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Bell className="h-7 w-7" strokeWidth={1.8} />
              </span>
              <h2 className="mt-4 text-base font-bold text-ink">You&apos;re all caught up</h2>
              <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-slate-500">
                New likes, comments, connections, and system updates will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {groupNotifications(data.items).map((row) => {
                if (row.kind === 'group') {
                  return (
                    <li key={`group-${row.ruleId}`}>
                      <NotificationGroupRow
                        group={row}
                        size="md"
                        onOpen={(notification) => void openNotification(notification)}
                        footerFor={(notification) => (
                          <span className="mt-2 flex items-center gap-2 text-xs font-medium text-muted">
                            <span>{timeAgo(notification.createdAt)}</span>
                          </span>
                        )}
                      />
                    </li>
                  );
                }
                const notification = row.notification;
                const presentation = notificationPresentation(notification);
                return (
                  <li key={notification.id} className="group relative">
                    <button
                      type="button"
                      aria-label="Remove notification"
                      title="Remove"
                      onClick={() => void removeOne(notification)}
                      className="absolute right-3 top-3 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 opacity-0 transition-opacity hover:bg-slate-100 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                    >
                      <X className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void openNotification(notification)}
                      className={`flex w-full cursor-pointer items-start gap-4 py-4 pl-5 pr-12 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none ${
                        notification.isRead ? 'bg-white' : 'bg-[#f7f9ff]'
                      }`}
                    >
                      <NotificationContent
                        notification={notification}
                        size="md"
                        footer={
                          <span className="mt-2 flex items-center gap-2 text-xs font-medium text-muted">
                            <span>{timeAgo(notification.createdAt)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{presentation.label}</span>
                          </span>
                        }
                      />
                      {!notification.isRead ? (
                        <span aria-label="Unread" className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-primary" />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {data?.nextCursor ? (
            <div className="flex items-center justify-center border-t border-slate-100 px-5 py-4">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadMore()}
                className="min-h-[40px] cursor-pointer rounded-xl border border-slate-300 px-5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadingMore ? 'Loading...' : 'Load more'}
              </button>
            </div>
          ) : null}

          <div className="border-t border-slate-100 px-5 py-4">
            <Link href="/settings#notifications-alerts" className="text-sm font-semibold text-primary hover:underline">
              Manage notification settings
            </Link>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
