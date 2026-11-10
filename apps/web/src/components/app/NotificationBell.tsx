'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';

import BarPopover from './BarPopover';
import { listNotifications, markAllNotificationsRead, markNotificationRead, notificationHasUnread } from '@/lib/api/notifications';
import { NotificationsError } from '@/lib/api/notifications';

export default function NotificationBell() {
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<
    Array<{
      id: string;
      type: string;
      read: boolean;
      createdAt: string;
      actor: { name: string | null; avatarUrl: string | null } | null;
      post: { id: string; title: string | null } | null;
    }>
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const refreshAll = async () => {
      try {
        const [count, list] = await Promise.all([
          notificationHasUnread(),
          listNotifications(undefined, 10),
        ]);
        if (!cancelled) {
          setUnreadCount(count);
          setNotifications(list.notifications);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof NotificationsError ? err.message : 'Cannot load notifications.');
      }
    };

    const timer = setInterval(refreshAll, 30_000);
    refreshAll();

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [refresh]);

  return (
    <BarPopover
      label="Notifications"
      icon={Bell}
      title={(unreadCount ?? 0) > 0 ? `${unreadCount} new notification${(unreadCount ?? 0) > 1 ? 's' : ''}` : 'Notifications'}
      footer={(close) => (
        <>
          <Link
            href="/notifications"
            onClick={close}
            className="flex min-h-[44px] items-center justify-center px-4 text-sm font-semibold text-[#3525cd] transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
          >
            View all notifications
          </Link>
          {(unreadCount ?? 0) > 0 ? (
            <button
              type="button"
              onClick={async () => {
                try {
                  await markAllNotificationsRead();
                  setRefresh((r) => r + 1);
                } catch (err) {
                  setError(err instanceof NotificationsError ? err.message : 'Could not mark as read.');
                }
              }}
              className="flex min-h-[44px] items-center justify-center px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Mark all as read
            </button>
          ) : null}
        </>
      )}
    >
      {error ? (
        <div className="px-6 py-8 text-center">
          <p className="mt-3 text-sm font-semibold text-[#b3261e]">{error}</p>
          <button
            type="button"
            onClick={() => setRefresh((r) => r + 1)}
            className="mt-2 inline-flex min-h-[44px] items-center rounded-xl bg-[#3525cd] px-4 text-sm font-semibold text-white hover:bg-[#2b1ea8]"
          >
            Try again
          </button>
        </div>
      ) : notifications.length === 0 ? (
        <div className="px-6 py-8 text-center">
          <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#eff4ff] text-[#3525cd]">
            <Bell className="h-6 w-6" strokeWidth={1.8} />
          </span>
          <p className="mt-3 text-sm font-semibold text-[#0b1c30]">You&apos;re all caught up</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Likes, comments and replies will show up here as they happen.
          </p>
        </div>
      ) : (
        <div className="p-2">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              className="flex w-full items-center gap-3 p-3 hover:bg-slate-50"
              onClick={() => {
                markNotificationRead(n.id);
                setRefresh((r) => r + 1);
              }}
            >
              {n.actor ? (
                <span className="relative">
                  {n.actor.avatarUrl ? (
                    <img src={n.actor.avatarUrl} alt="Actor avatar" className="h-8 w-8 rounded-full" />
                  ) : (
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#3525cd] text-xs font-black text-white">
                      {n.actor.name ? n.actor.name.charAt(0).toUpperCase() : '?'}
                    </span>
                  )}
                </span>
              ) : (
                <span className="h-8 w-8 flex-shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#0b1c30] truncate">{n.actor?.name ?? 'Someone'}</p>
                <p className="text-xs text-[#565e74] truncate">
                  {n.post?.title ? `Interacted with ${n.post.title}` : 'Sent you a notification'}
                </p>
                <p className="text-[10px] text-[#94a3b8]">{new Date(n.createdAt).toLocaleDateString()}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </BarPopover>
  );
}
