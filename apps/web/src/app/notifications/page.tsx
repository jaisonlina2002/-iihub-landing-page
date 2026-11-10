'use client';

import { useEffect, useState } from 'react';

import AppShell from '@/components/app/AppShell';
import {
  listNotifications,
  markNotificationRead,
  NotificationsError,
  type Notification,
  type NotificationType,
} from '@/lib/api/notifications';

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

const PILL: Record<NotificationType, string> = {
  like: 'bg-amber-100 text-amber-800 ring-amber-300',
  reshare: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  comment: 'bg-indigo-100 text-indigo-800 ring-indigo-300',
  org_approved: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  org_rejected: 'bg-rose-100 text-rose-800 ring-rose-300',
  org_suspended: 'bg-rose-100 text-rose-800 ring-rose-300',
  org_reinstated: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  application_shortlisted: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  application_rejected: 'bg-rose-100 text-rose-800 ring-rose-300',
};

const PILL_LABEL: Record<NotificationType, string> = {
  like: 'Liked',
  reshare: 'Reshared',
  comment: 'Commented',
  org_approved: 'Organisation approved',
  org_rejected: 'Organisation rejected',
  org_suspended: 'Organisation suspended',
  org_reinstated: 'Organisation reinstated',
  application_shortlisted: 'Application shortlisted',
  application_rejected: 'Application rejected',
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listNotifications()
      .then((data) => !cancelled && setNotifications(data.notifications))
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof NotificationsError ? err.message : 'Something went wrong. Please try again.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  if (error) {
    return (
      <AppShell>
        <section className={`${card} mx-auto max-w-2xl space-y-4 p-6 text-center`}>
          <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            className={`rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 ${focus}`}
          >
            Try again
          </button>
        </section>
      </AppShell>
    );
  }

  if (!notifications) {
    return (
      <AppShell>
        <p className="mx-auto max-w-2xl py-10 text-center text-sm text-slate-500">Loading your notifications…</p>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        <header className={`${card} p-5 sm:p-6`}>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">Notifications</h1>
          <p className="mt-1 text-sm text-slate-600">
            Likes, comments, replies and organisation decisions related to your posts and applications.
          </p>
        </header>

        {notifications.length === 0 ? (
          <section className={`${card} p-6 text-center`}>
            <p className="text-sm text-slate-600">
              Nothing yet. Likes, comments and replies on your posts will show up here as they happen.
            </p>
          </section>
        ) : (
          <ul className="space-y-3">
            {notifications.map((notification) => (
              <NotificationRow
                key={notification.id}
                notification={notification}
                onRead={() => setReload((n) => n + 1)}
              />
            ))}
          </ul>
        )}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            className={`inline-flex min-h-[44px] items-center rounded-xl bg-[#3525cd] px-4 text-sm font-semibold text-white hover:bg-[#2b1ea8] ${focus}`}
          >
            Mark all as read
          </button>
        </div>
      </div>
    </AppShell>
  );
}

function NotificationRow({
  notification,
  onRead,
}: {
  notification: Notification;
  onRead: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function markRead() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await markNotificationRead(notification.id);
      onRead();
    } catch (err) {
      setError(err instanceof NotificationsError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`${card} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold text-slate-900">
            {notification.actor?.name ?? 'Someone'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {notification.post?.title ? `Interacted with “${notification.post.title}”` : 'Sent you a notification'}
            {notification.application ? ` · ${notification.application.postTitle}` : ''}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1">
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${PILL[notification.type]}`}
            >
              {PILL_LABEL[notification.type]}
            </span>
            <span className="text-[10px] text-[#94a3b8]">{formatDate(notification.createdAt)}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {!notification.read ? (
            <button
              type="button"
              disabled={busy}
              onClick={markRead}
              className={`min-h-[36px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 ${focus}`}
            >
              {busy ? 'Marking…' : 'Mark as read'}
            </button>
          ) : (
            <span className="text-[10px] text-emerald-600 font-semibold">Read</span>
          )}
        </div>
      </div>
      {error ? <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p> : null}
    </li>
  );
}
