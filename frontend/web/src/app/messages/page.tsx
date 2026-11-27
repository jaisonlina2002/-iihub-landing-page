'use client';

import { ArrowLeft, MessageSquare, Settings } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';

import AppShell from '@/shared/layout/AppShell';
import ChatThread from '@/features/messaging/components/ChatThread';
import ConversationList from '@/features/messaging/components/ConversationList';
import MessagingSettingsSheet from '@/features/messaging/components/MessagingSettingsSheet';
import { fetchInbox, heartbeat, type InboxItem } from '@/features/messaging/api/messaging';
import { useChatSocket } from '@/features/messaging/hooks/useChatSocket';

/** "I am here" for people who switched online status on (the server ignores it otherwise). */
const HEARTBEAT_MS = 60_000;

/**
 * /messages and /messages?c=<conversation>.
 *
 * Mobile first: one column. Without ?c the list fills the screen; with ?c the
 * conversation fills it, with a back button to the list. From md up the list
 * and the conversation sit side by side. The whole page is the height of the
 * screen below the header (dvh, so it follows the phone keyboard), and only
 * the list and the messages scroll - the page itself never scrolls sideways.
 */
export default function MessagesPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <Messages />
      </Suspense>
    </AppShell>
  );
}

function Messages() {
  const router = useRouter();
  const params = useSearchParams();
  const active = params.get('c');
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const load = useCallback(() => {
    fetchInbox()
      .then((page) => {
        setItems(page.items);
        setCursor(page.nextCursor);
        setError(false);
      })
      .catch(() => setError(true));
  }, []);

  useEffect(() => load(), [load]);
  useChatSocket({ onMessage: load, onConversation: load, onReconnect: load });

  useEffect(() => {
    void heartbeat();
    const timer = setInterval(() => void heartbeat(), HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, []);

  async function more() {
    if (!cursor) return;
    try {
      const page = await fetchInbox(cursor);
      setItems((list) => [...(list ?? []), ...page.items.filter((i) => !(list ?? []).some((x) => x.id === i.id))]);
      setCursor(page.nextCursor);
    } catch {
      setError(true);
    }
  }

  const back = () => router.push('/messages');

  return (
    <div className="mx-auto flex h-[calc(100dvh-63px)] w-full max-w-6xl overflow-hidden bg-white sm:h-[calc(100dvh-79px)] md:my-0 md:border-x md:border-slate-200">
      {/* The list: the whole screen on phones (hidden while a chat is open), a column from md up. */}
      <section
        aria-label="Conversations"
        className={`${active ? 'hidden md:flex' : 'flex'} min-h-0 w-full flex-col border-slate-200 md:w-[340px] md:shrink-0 md:border-r`}
      >
        <div className="flex min-h-[60px] items-center justify-between gap-2 border-b border-slate-200 px-4">
          <div className="flex min-w-0 items-center gap-1">
            {!active ? (
              <button
                type="button"
                onClick={() => router.back()}
                aria-label="Back"
                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:hidden"
              >
                <ArrowLeft className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
              </button>
            ) : null}
            <h1 className="truncate text-lg font-bold text-ink">Messages</h1>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Messaging settings"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {error ? (
            <p className="px-4 py-8 text-center text-sm text-muted">
              Messages could not be loaded.{' '}
              <button type="button" onClick={load} className="font-semibold text-primary underline">
                Try again
              </button>
            </p>
          ) : items === null ? (
            <div aria-busy="true" className="space-y-4 p-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex animate-pulse items-center gap-3">
                  <span className="h-11 w-11 rounded-full bg-slate-100" />
                  <span className="h-3 flex-1 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
                <MessageSquare className="h-6 w-6" strokeWidth={1.8} />
              </span>
              <p className="mt-3 text-sm font-semibold text-ink">No conversations yet</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Open someone’s profile and tap Message to start one.</p>
            </div>
          ) : (
            <>
              <ConversationList items={items} activeId={active} />
              {cursor ? (
                <div className="p-3 text-center">
                  <button type="button" onClick={() => void more()} className="min-h-[44px] rounded-full px-4 text-sm font-semibold text-primary hover:bg-primary-soft">
                    Show more
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </section>

      {/* The conversation: full screen on phones when one is open; the right side from md up. */}
      <section aria-label="Conversation" className={`${active ? 'flex' : 'hidden md:flex'} min-h-0 min-w-0 flex-1 flex-col`}>
        {active ? (
          <ChatThread key={active} conversationId={active} onBack={back} onChanged={load} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            <MessageSquare className="h-10 w-10 text-slate-300" aria-hidden="true" />
            <p className="text-sm font-semibold text-ink">Select a conversation</p>
            <p className="text-xs text-muted">Choose a chat on the left, or message someone from their profile.</p>
          </div>
        )}
      </section>

      <MessagingSettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
