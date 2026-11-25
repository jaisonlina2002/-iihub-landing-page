'use client';

import Link from 'next/link';
import { MessageSquare } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import BarPopover from '../../../shared/layout/BarPopover';
import { fetchInbox, fetchUnread, type InboxItem } from '../api/messaging';
import { useChatSocket } from '../hooks/useChatSocket';
import ConversationList from './ConversationList';

/** How many chats the bar panel shows; the rest are on /messages. */
const PANEL_ROWS = 8;

/**
 * The bar's Messages button, like other platforms: the button carries the
 * unread total, and opening it lists all your chats (newest first). A row opens
 * that chat on /messages; "See all messages" opens the full page. The count
 * comes from the server (Redis-backed) and live from the socket.
 */
export default function MessagesMenu() {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchUnread()
      .then((count) => !cancelled && setUnread(count))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useChatSocket({ onUnread: setUnread });

  return (
    <BarPopover
      label={unread > 0 ? `Messages, ${unread} unread` : 'Messages'}
      icon={MessageSquare}
      title="Messages"
      badge={unread > 0 ? (unread > 99 ? '99+' : unread) : undefined}
      footer={(close) => (
        <Link
          href="/messages"
          onClick={close}
          className="flex min-h-[44px] items-center justify-center px-4 text-sm font-semibold text-primary hover:bg-[#f8fafc]"
        >
          See all messages
        </Link>
      )}
    >
      {(close) => <RecentChats onNavigate={close} />}
    </BarPopover>
  );
}

/** The panel body: mounted when the panel opens, so the list is read on demand. */
function RecentChats({ onNavigate }: { onNavigate: () => void }) {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    fetchInbox()
      .then((page) => {
        setItems(page.items.slice(0, PANEL_ROWS));
        setError(false);
      })
      .catch(() => setError(true));
  }, []);

  useEffect(() => load(), [load]);
  // A new message moves its chat to the top while the panel is open.
  useChatSocket({ onMessage: load, onConversation: load });

  if (error) {
    return <p className="px-4 py-6 text-center text-sm text-muted">Messages could not be loaded. Try again.</p>;
  }
  if (items === null) {
    return (
      <div aria-busy="true" className="space-y-3 px-4 py-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex animate-pulse items-center gap-3">
            <span className="h-11 w-11 rounded-full bg-slate-100" />
            <span className="h-3 flex-1 rounded bg-slate-100" />
          </div>
        ))}
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="px-6 py-8 text-center">
        <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
          <MessageSquare className="h-6 w-6" strokeWidth={1.8} />
        </span>
        <p className="mt-3 text-sm font-semibold text-ink">No conversations yet</p>
        <p className="mt-1 text-xs leading-5 text-slate-500">Message someone from their profile to start a conversation.</p>
      </div>
    );
  }
  return <ConversationList items={items} onNavigate={onNavigate} />;
}
