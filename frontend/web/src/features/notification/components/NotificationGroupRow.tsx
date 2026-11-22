'use client';

import { useState, type ReactNode } from 'react';
import { Briefcase, ChevronDown } from 'lucide-react';

import type { NotificationItem } from '@/features/notification/api/notifications';
import { openAlertsModal } from '@/features/notification/custom-alerts/modal';
import type { NotificationGroup } from '@/features/notification/group';

import NotificationContent from './NotificationContent';

/**
 * Several matches of one alert as one row. It only changes how they are drawn: expanding it lists
 * every match, and each one opens its own post. "View all" goes to the Alerts page for that alert.
 */
export default function NotificationGroupRow({
  group,
  size = 'sm',
  onOpen,
  footerFor,
}: {
  group: NotificationGroup;
  size?: 'sm' | 'md';
  onOpen: (notification: NotificationItem) => void;
  footerFor: (notification: NotificationItem) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const count = group.items.length;
  const big = size === 'md';

  return (
    <div className={group.unread > 0 ? 'bg-[#f7f9ff]' : 'bg-white'}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`flex w-full cursor-pointer items-start gap-3 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none ${big ? 'px-5 py-4' : 'px-4 py-3'}`}
      >
        <span aria-hidden="true" className={`mt-0.5 flex shrink-0 items-center justify-center rounded-full bg-[#eef2ff] text-primary ${big ? 'h-11 w-11' : 'h-9 w-9'}`}>
          <Briefcase className="h-4 w-4" strokeWidth={2} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-ink ${big ? 'text-sm leading-6' : 'text-[13px] leading-5'} ${group.unread > 0 ? 'font-medium' : ''}`}>
            <strong className="font-bold">{count} new matches</strong> for &ldquo;{group.alertName}&rdquo;
          </span>
          <span className={`mt-0.5 block text-slate-500 ${big ? 'text-sm' : 'text-xs'}`}>
            {group.unread > 0 ? `${group.unread} unread · ` : ''}
            {open ? 'Hide the matches' : `Show the ${count} matches`}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className={`mt-1.5 h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open ? (
        <ul className="divide-y divide-slate-100 border-t border-slate-100 bg-white">
          {group.items.map((notification) => (
            <li key={notification.id}>
              <button
                type="button"
                onClick={() => onOpen(notification)}
                className={`flex w-full cursor-pointer items-start gap-3 py-3 pl-4 pr-4 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none ${notification.isRead ? '' : 'bg-[#f7f9ff]'}`}
              >
                <NotificationContent notification={notification} size={size} footer={footerFor(notification)} />
                {!notification.isRead ? <span aria-label="Unread" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" /> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className={`border-t border-slate-100 ${big ? 'px-5' : 'px-4'}`}>
        <button
          type="button"
          onClick={() => openAlertsModal({ tab: 'matches', ruleId: group.ruleId })}
          className="flex min-h-[40px] cursor-pointer items-center text-sm font-semibold text-primary hover:underline focus-visible:outline-none"
        >
          View all {count} matches
        </button>
      </div>
    </div>
  );
}
