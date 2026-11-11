'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';

import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from '@/lib/api/notifications';
import { useNotificationsSocket, type NotificationSocketPayload } from '@/lib/notifications/useNotificationsSocket';
import { notificationPresentation } from '@/components/notifications/notification-config';
import NotificationContent from '@/components/notifications/NotificationContent';
import NotificationGroupRow from '@/components/notifications/NotificationGroupRow';
import { groupNotifications } from '@/lib/notifications/group';

import BarPopover from './BarPopover';
import { SkeletonList, SkeletonRegion } from '@/components/ui/Skeleton';

function formatCount(count: number) {
  return count > 99 ? '99+' : String(count);
}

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

export default function NotificationBell() {
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);

  const loadUnread = useCallback(async () => {
    try {
      setUnreadCount(await fetchUnreadCount());
    } catch {
      setUnreadCount(0);
    }
  }, []);

  const loadLatest = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetchNotifications(false);
      setItems(response.items.slice(0, 5));
      setUnreadCount(response.unreadCount);
      setLoaded(true);
    } catch {
      setItems([]);
      setLoaded(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const onNew = useCallback(
    (payload: NotificationSocketPayload) => {
      setUnreadCount(payload.count);
      if (payload.latest) {
        setItems((current) => [payload.latest!, ...current].slice(0, 5));
        setLoaded(true);
      }
    },
    [],
  );

  const onCount = useCallback((count: number) => setUnreadCount(count), []);

  useNotificationsSocket({
    onNew,
    onCount,
    onStatus: setSocketConnected,
  });

  useEffect(() => {
    void loadUnread();
    void loadLatest();
  }, [loadUnread, loadLatest]);

  useEffect(() => {
    if (socketConnected) return undefined;
    const timer = window.setInterval(() => void loadUnread(), 15_000);
    return () => window.clearInterval(timer);
  }, [socketConnected, loadUnread]);

  const openNotification = async (notification: NotificationItem) => {
    if (!notification.isRead) {
      try {
        await markNotificationRead(notification.id);
        setItems((current) =>
          current.map((item) =>
            item.id === notification.id ? { ...item, isRead: true } : item,
          ),
        );
        setUnreadCount((count) => Math.max(0, count - 1));
      } catch {
        // Keep the notification visible if the read request fails.
      }
    }
    window.location.assign(notificationPresentation(notification).href);
  };

  const markAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setItems((current) => current.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Leave the unread state unchanged on failure.
    }
  };

  return (
    <BarPopover
      label="Notifications"
      icon={Bell}
      title="Notifications"
      badge={
        unreadCount > 0 ? (
          <span role="status" aria-label={`${formatCount(unreadCount)} unread notifications`}>
            {formatCount(unreadCount)}
          </span>
        ) : undefined
      }
      footer={(close) => (
        <div className="flex items-center justify-between px-2">
          <Link
            href="/notifications"
            onClick={close}
            className="flex min-h-[44px] items-center px-3 text-sm font-semibold text-[#3525cd] transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
          >
            Show all
          </Link>
          <Link
            href="/settings#notifications-alerts"
            onClick={close}
            className="flex min-h-[44px] items-center px-3 text-sm font-semibold text-[#3525cd] transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
          >
            Notification settings
          </Link>
        </div>
      )}
    >
      <div className="max-h-[480px] overflow-y-auto">
        {loading && !loaded ? (
          <SkeletonRegion label="Loading notifications…" testId="bell-skeleton">
            <SkeletonList rows={3} avatar={36} lines={1} className="px-4 py-3" listClassName="divide-y divide-slate-100" />
          </SkeletonRegion>
        ) : items.length === 0 ? (
          <div className="px-6 py-8 text-center">
            <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#eff4ff] text-[#3525cd]">
              <Bell className="h-6 w-6" strokeWidth={1.8} />
            </span>
            <p className="mt-3 text-sm font-semibold text-[#0b1c30]">You&apos;re all caught up</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Likes, reviews and replies will show up here as they happen.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
              <p className="text-xs font-semibold text-slate-500">{unreadCount} unread</p>
              {unreadCount > 0 ? (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="cursor-pointer text-xs font-semibold text-[#3525cd] hover:underline"
                >
                  Mark all read
                </button>
              ) : null}
            </div>
            <ul className="divide-y divide-slate-100">
              {groupNotifications(items).map((row) => {
                if (row.kind === 'group') {
                  return (
                    <li key={`group-${row.ruleId}`}>
                      <NotificationGroupRow
                        group={row}
                        onOpen={(notification) => void openNotification(notification)}
                        footerFor={(notification) => (
                          <span className="mt-1 block text-[11px] font-medium text-slate-400">{timeAgo(notification.createdAt)}</span>
                        )}
                      />
                    </li>
                  );
                }
                const notification = row.notification;
                return (
                  <li key={notification.id}>
                    <button
                      type="button"
                      onClick={() => void openNotification(notification)}
                      className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none ${
                        notification.isRead ? 'bg-white' : 'bg-[#f7f9ff]'
                      }`}
                    >
                      <NotificationContent
                        notification={notification}
                        footer={
                          <span className="mt-1 block text-[11px] font-medium text-slate-400">
                            {timeAgo(notification.createdAt)}
                          </span>
                        }
                      />
                      {!notification.isRead ? (
                        <span aria-label="Unread" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#3525cd]" />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </BarPopover>
  );
}
