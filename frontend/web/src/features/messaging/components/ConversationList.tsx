'use client';

import Link from 'next/link';

import Avatar from '@/shared/ui/Avatar';
import { shortTime, type InboxItem } from '@/features/messaging/api/messaging';

/** The small label a row carries when it is not an ordinary open chat. */
function stateTag(item: InboxItem): { text: string; tone: string } | null {
  if (item.state === 'request' && item.requestToMe) return { text: 'Request', tone: 'bg-amber-100 text-amber-800' };
  if (item.state === 'request') return { text: 'Awaiting reply', tone: 'bg-slate-100 text-slate-600' };
  if (item.state === 'declined') return { text: 'Closed', tone: 'bg-slate-100 text-slate-500' };
  if (item.state === 'expired') return { text: 'No reply', tone: 'bg-slate-100 text-slate-500' };
  return null;
}

/**
 * Chats, newest first: picture, name, time, the last message and the unread
 * count. Every row is a link to /messages?c=<id> (thumb-sized: at least 64px
 * tall), so the bar panel and the messages page share one list. Long names and
 * previews truncate inside the row; nothing overflows sideways.
 */
export default function ConversationList({
  items,
  activeId,
  onNavigate,
}: {
  items: InboxItem[];
  activeId?: string | null;
  /** Called when a row is followed (the bar panel closes itself). */
  onNavigate?: () => void;
}) {
  return (
    <ul aria-label="Conversations" className="divide-y divide-slate-100">
      {items.map((item) => {
        const tag = stateTag(item);
        const active = item.id === activeId;
        const preview = item.lastMessage
          ? `${item.lastMessage.mine ? 'You: ' : ''}${item.lastMessage.body}`
          : item.state === 'request' && item.requestToMe
            ? 'Wants to talk to you'
            : 'No messages';
        return (
          <li key={item.id}>
            <Link
              href={`/messages?c=${item.id}`}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[64px] min-w-0 items-center gap-3 px-4 py-3 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
                active ? 'bg-primary-soft' : 'hover:bg-[#f8fafc]'
              }`}
            >
              <Avatar src={item.other.avatarUrl ?? undefined} name={item.other.name} size={44} className="shrink-0" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 items-baseline justify-between gap-2">
                  <span className={`truncate text-sm ${item.unread > 0 ? 'font-bold text-ink' : 'font-semibold text-ink'}`}>
                    {item.other.name}
                  </span>
                  {item.lastMessageAt ? (
                    <time dateTime={item.lastMessageAt} className="shrink-0 text-[11px] tabular-nums text-muted">
                      {shortTime(item.lastMessageAt)}
                    </time>
                  ) : null}
                </span>
                <span className="flex min-w-0 items-center gap-2">
                  {tag ? (
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${tag.tone}`}>{tag.text}</span>
                  ) : null}
                  <span className={`min-w-0 flex-1 truncate text-xs ${item.unread > 0 ? 'font-semibold text-ink' : 'text-muted'}`}>
                    {preview}
                  </span>
                  {item.unread > 0 ? (
                    <span
                      aria-label={`${item.unread} unread`}
                      className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold tabular-nums text-white"
                    >
                      {item.unread > 99 ? '99+' : item.unread}
                    </span>
                  ) : null}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
