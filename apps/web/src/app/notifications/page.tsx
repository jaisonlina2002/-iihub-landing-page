'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';

import AppShell from '@/components/app/AppShell';
import { notificationPresentation } from '@/components/notifications/notification-config';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
  type NotificationsResponse,
} from '@/lib/api/notifications';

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
  const [page, setPage] = useState(1);
  const [data, setData] = useState<NotificationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchNotifications(tab === 'unread', page));
    } catch {
      setError('Notifications could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [page, tab]);

  useEffect(() => {
    void load();
  }, [load]);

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

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <section aria-labelledby="notifications-heading" className="overflow-hidden rounded-2xl border border-[#c3ceec] bg-white shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h1 id="notifications-heading" className="text-xl font-black text-[#0b1c30]">
                Notifications
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                {data?.unreadCount ?? 0} unread
              </p>
            </div>
            {(data?.unreadCount ?? 0) > 0 ? (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#3525cd] px-4 text-sm font-bold text-white transition-colors hover:bg-[#2b1ea8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
              >
                Mark all read
              </button>
            ) : null}
          </div>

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
                onClick={() => {
                  setTab(value);
                  setPage(1);
                }}
                className={`relative min-h-[44px] cursor-pointer px-3 pt-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] ${
                  tab === value ? 'text-[#3525cd]' : 'text-slate-500 hover:text-[#3525cd]'
                }`}
              >
                {label}
                {tab === value ? (
                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[#3525cd]" />
                ) : null}
              </button>
            ))}
          </div>

          {error ? (
            <div role="alert" className="m-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          ) : loading && !data ? (
            <div className="space-y-3 p-5" aria-label="Loading notifications">
              {[0, 1, 2].map((index) => (
                <div key={index} className="h-20 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#eff4ff] text-[#3525cd]">
                <Bell className="h-7 w-7" strokeWidth={1.8} />
              </span>
              <h2 className="mt-4 text-base font-bold text-[#0b1c30]">You&apos;re all caught up</h2>
              <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-slate-500">
                New likes, comments, connections, and system updates will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.items.map((notification) => {
                const presentation = notificationPresentation(notification);
                const Icon = presentation.Icon;
                return (
                  <li key={notification.id}>
                    <button
                      type="button"
                      onClick={() => void openNotification(notification)}
                      className={`flex w-full cursor-pointer items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none ${
                        notification.isRead ? 'bg-white' : 'bg-[#f7f9ff]'
                      }`}
                    >
                      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#eef2ff] text-[#3525cd]">
                        <Icon className="h-5 w-5" strokeWidth={2} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-[#0b1c30]">
                          {notification.title}
                        </span>
                        {notification.body ? (
                          <span className="mt-1 block text-sm leading-6 text-slate-500">
                            {notification.body}
                          </span>
                        ) : null}
                        <span className="mt-2 flex items-center gap-2 text-xs font-medium text-slate-400">
                          <span>{timeAgo(notification.createdAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{presentation.label}</span>
                        </span>
                      </span>
                      {!notification.isRead ? (
                        <span aria-label="Unread" className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-[#3525cd]" />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {data && data.total > data.limit ? (
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-4">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                className="min-h-[40px] cursor-pointer rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-xs font-semibold text-slate-500">
                Page {data.page} of {Math.ceil(data.total / data.limit)}
              </span>
              <button
                type="button"
                disabled={page >= Math.ceil(data.total / data.limit)}
                onClick={() => setPage((value) => value + 1)}
                className="min-h-[40px] cursor-pointer rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          ) : null}

          <div className="border-t border-slate-100 px-5 py-4">
            <Link href="/settings#notifications-alerts" className="text-sm font-semibold text-[#3525cd] hover:underline">
              Manage notification settings
            </Link>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
