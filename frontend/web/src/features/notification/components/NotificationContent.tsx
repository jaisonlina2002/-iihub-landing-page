import type { ReactNode } from 'react';

import { formatDate } from '@/shared/utils/preferences';
import { initialsOf } from '@/shared/utils/text';
import UserLink from '@/features/profile/components/UserLink';
import type { NotificationItem } from '@/features/notification/api/notifications';

import { notificationHeadline, notificationPresentation } from './notification-config';

/**
 * What one notification looks like, the way social apps draw it: the person's
 * picture with a small type badge, "Name did something" in one line, and a
 * preview of what they wrote underneath. Used by the bell and the full page.
 */
export default function NotificationContent({
  notification,
  size = 'sm',
  footer,
}: {
  notification: NotificationItem;
  size?: 'sm' | 'md';
  /** Extra line under the preview (the time, the type). */
  footer?: ReactNode;
}) {
  const presentation = notificationPresentation(notification);
  const Icon = presentation.Icon;
  const headline = notificationHeadline(notification);
  const actor = notification.actor;
  const big = size === 'md';
  const match = notification.type === 'custom_match' ? (notification.data ?? {}) : null;
  const published = match?.publishedAt ? formatDate(match.publishedAt) : null;
  const avatar = big ? 'h-11 w-11' : 'h-9 w-9';

  return (
    <>
      <span className="relative mt-0.5 shrink-0">
        {actor?.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={actor.avatarUrl} alt="" className={`${avatar} rounded-full object-cover`} />
        ) : actor ? (
          <span
            aria-hidden="true"
            className={`${avatar} flex items-center justify-center rounded-full bg-[#eef2ff] text-xs font-bold text-primary`}
          >
            {initialsOf(actor.fullName)}
          </span>
        ) : (
          <span aria-hidden="true" className={`${avatar} flex items-center justify-center rounded-full bg-[#eef2ff] text-primary`}>
            <Icon className="h-4 w-4" strokeWidth={2} />
          </span>
        )}
        {actor ? (
          <span
            aria-hidden="true"
            className="absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-white bg-primary text-white"
          >
            <Icon className="h-2.5 w-2.5" strokeWidth={2.5} />
          </span>
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-ink ${big ? 'text-sm leading-6' : 'text-[13px] leading-5'} ${notification.isRead ? '' : 'font-medium'}`}>
          {headline.actorName ? (
              <UserLink username={actor?.username} className="font-bold">
                {headline.actorName}
              </UserLink>
            ) : null}
          {headline.actorName ? ' ' : null}
          {headline.text}
        </span>
        {match ? (
          <span className={`mt-0.5 block text-slate-600 ${big ? 'text-sm' : 'text-xs'}`}>
            {[match.source ? `by ${match.source}` : null, published ? `published ${published}` : null].filter(Boolean).join(' · ')}
          </span>
        ) : null}
        {notification.body ? (
          <span className={`mt-0.5 line-clamp-2 block text-slate-500 ${big ? 'text-sm leading-6' : 'text-xs leading-5'}`}>
            {headline.quote ? `“${notification.body}”` : notification.body}
          </span>
        ) : null}
        {match?.alertName ? (
          <span className="mt-1 inline-block max-w-full truncate rounded-full bg-[#eef2ff] px-2 py-0.5 text-xs font-bold text-primary">
            Alert: {match.alertName}
          </span>
        ) : null}
        {footer}
      </span>
    </>
  );
}
