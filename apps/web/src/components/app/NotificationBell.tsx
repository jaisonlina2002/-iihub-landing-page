'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';

import BarPopover from './BarPopover';

/**
 * The bar's notification bell.
 *
 * There is no notifications service yet, so this deliberately shows an honest
 * empty state and no unread count — a made-up badge would teach people to
 * ignore the one that matters later. When the API lands, the panel body becomes
 * the list and the button gains the real count.
 */
export default function NotificationBell() {
  return (
    <BarPopover
      label="Notifications"
      icon={Bell}
      title="Notifications"
      footer={(close) => (
        <Link
          href="/settings#notifications-alerts"
          onClick={close}
          className="flex min-h-[44px] items-center justify-center px-4 text-sm font-semibold text-[#3525cd] transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
        >
          Notification settings
        </Link>
      )}
    >
      <div className="px-6 py-8 text-center">
        <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#eff4ff] text-[#3525cd]">
          <Bell className="h-6 w-6" strokeWidth={1.8} />
        </span>
        <p className="mt-3 text-sm font-semibold text-[#0b1c30]">You&apos;re all caught up</p>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          Likes, comments and replies will show up here as they happen.
        </p>
      </div>
    </BarPopover>
  );
}
