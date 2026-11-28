'use client';

import Link from 'next/link';
import { AlertTriangle, ArrowLeft, BadgeCheck, FileText, MoreVertical, Pencil, Pin, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import Avatar from '@/shared/ui/Avatar';
import { getErrorMessage } from '@/shared/api-client/client';
import {
  acceptRequest,
  blockFromChat,
  chatAttachmentUrl,
  clearChat,
  DECLINE_OPTIONS,
  declineRequest,
  deleteMessage,
  editMessage,
  fetchThread,
  markRead,
  MESSAGE_EDIT_WINDOW_MS,
  newClientMsgId,
  purposeLabel,
  REPORT_REASONS,
  reportConversation,
  sendMessage,
  sendTyping,
  shortTime,
  toggleArchive,
  toggleMute,
  type ChatMessage,
  type ReportReason,
  type ThreadHeader,
} from '@/features/messaging/api/messaging';
import { useChatSocket } from '@/features/messaging/hooks/useChatSocket';
import Composer from './Composer';
import Sheet from './Sheet';

const FLAG_TEXT: Record<string, string> = {
  payment_ask: 'Genuine internships and mentors never ask you to pay. Be careful, and report this if it looks wrong.',
  short_link: 'This message has a shortened link. Check where it goes before you open it.',
};

/** Replace a message (matched by id or by the sender's client id), or add it. */
function upsert(list: ChatMessage[], message: ChatMessage): ChatMessage[] {
  const at = list.findIndex(
    (m) => m.id === message.id || (message.clientMsgId && m.clientMsgId === message.clientMsgId),
  );
  if (at === -1) return [...list, message];
  const next = [...list];
  next[at] = message;
  return next;
}

/**
 * One conversation. Mobile first: the header carries a back button (hidden
 * from md up, where the list sits beside it), the trust strip and pinned post
 * wrap inside the width, and the composer sticks to the bottom above the
 * keyboard. Sends are optimistic with a client id; a failed send keeps its
 * id, so "Retry" can never create a duplicate.
 */
export default function ChatThread({
  conversationId,
  onBack,
  onChanged,
}: {
  conversationId: string;
  /** Back to the list (phones). */
  onBack: () => void;
  /** The thread changed in a way the list should reflect (read, accepted, cleared, blocked). */
  onChanged?: () => void;
}) {
  const [header, setHeader] = useState<ThreadHeader | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** A confirmation (not an error), e.g. "your report was sent". */
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<null | 'menu' | 'report' | 'block' | 'reportblock' | 'clear' | 'decline'>(null);
  const [reportSelected, setReportSelected] = useState(true);
  const [blockSelected, setBlockSelected] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>('spam');
  const [reportNote, setReportNote] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [typing, setTyping] = useState(false);
  const [menuMessageId, setMenuMessageId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  const scrollToEnd = () => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  const readUpTo = useCallback(
    (list: ChatMessage[]) => {
      const last = [...list].reverse().find((m) => !m.pending);
      if (last && !last.mine) {
        markRead(conversationId, last.id)
          .then(() => onChanged?.())
          .catch(() => undefined);
      }
    },
    [conversationId, onChanged],
  );

  const load = useCallback(async () => {
    try {
      const page = await fetchThread(conversationId);
      setHeader(page.conversation);
      setMessages(page.messages);
      setOlderCursor(page.olderCursor);
      setError(null);
      atBottom.current = true;
      requestAnimationFrame(scrollToEnd);
      readUpTo(page.messages);
    } catch (cause) {
      setError(getErrorMessage(cause) || 'This conversation could not be opened.');
    }
  }, [conversationId, readUpTo]);

  useEffect(() => {
    setHeader(null);
    setMessages([]);
    setNotice(null);
    void load();
  }, [load]);

  // Keep the newest message in view when one arrives and the reader is at the bottom.
  useEffect(() => {
    if (atBottom.current) requestAnimationFrame(scrollToEnd);
  }, [messages.length]);

  useChatSocket({
    onMessage: (message) => {
      if (message.conversationId !== conversationId) return;
      setMessages((list) => {
        const next = upsert(list, message);
        if (!message.mine) readUpTo(next);
        return next;
      });
    },
    onRead: (event) => {
      if (event.conversationId === conversationId && header && event.userId === header.other.id) {
        setHeader((h) => (h ? { ...h, otherReadUpTo: event.upToId } : h));
      }
    },
    onConversation: (event) => {
      if (event.conversationId === conversationId) void load();
    },
    onTyping: (event) => {
      if (event.conversationId !== conversationId || event.userId === header?.other.id) return;
      setTyping(event.typing);
    },
    onEdited: (event) => {
      if (event.conversationId !== conversationId) return;
      setMessages((list) => upsert(list, event.message));
    },
    onDeleted: (event) => {
      if (event.conversationId !== conversationId) return;
      if (event.scope === 'for_me' || !event.message) {
        setMessages((list) => list.filter((m) => m.id !== event.messageId));
      } else {
        setMessages((list) => upsert(list, event.message!));
      }
      onChanged?.();
    },
    onRevoked: (event) => {
      if (event.conversationId === conversationId) {
        onChanged?.();
        onBack();
      }
    },
    onReconnect: () => void load(),
  });

  async function loadOlder() {
    if (!olderCursor) return;
    const el = scroller.current;
    const fromBottom = el ? el.scrollHeight - el.scrollTop : 0;
    try {
      const page = await fetchThread(conversationId, { before: olderCursor });
      setMessages((list) => [...page.messages.filter((m) => !list.some((x) => x.id === m.id)), ...list]);
      setOlderCursor(page.olderCursor);
      // Keep the reader's place when older messages are added above.
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - fromBottom;
      });
    } catch {
      setNotice('Earlier messages could not be loaded.');
    }
  }

  async function deliver(clientMsgId: string, body: string, attachmentIds: string[] = []) {
    setMessages((list) =>
      upsert(list, {
        id: `pending-${clientMsgId}`,
        conversationId,
        mine: true,
        clientMsgId,
        kind: 'text',
        body,
        flags: [],
        held: false,
        createdAt: new Date().toISOString(),
        pending: 'sending',
      }),
    );
    atBottom.current = true;
    try {
      const saved = await sendMessage(conversationId, clientMsgId, body, attachmentIds);
      setMessages((list) => upsert(list, saved));
      onChanged?.();
    } catch (cause) {
      setMessages((list) => list.map((m) => (m.clientMsgId === clientMsgId && m.pending ? { ...m, pending: 'failed' } : m)));
      setNotice(getErrorMessage(cause) || 'Your message was not sent.');
    }
  }

  async function act(run: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setNotice(null);
    try {
      await run();
      setSheet(null);
      after?.();
    } catch (cause) {
      setNotice(getErrorMessage(cause) || 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit(message: ChatMessage) {
    const body = editText.trim();
    if (!body) return;
    if (Date.now() - new Date(message.createdAt).getTime() > MESSAGE_EDIT_WINDOW_MS) {
      setNotice('You can only edit a message for 60 seconds after sending it.');
      setEditingId(null);
      return;
    }
    await act(async () => {
      const saved = await editMessage(conversationId, message.id, body);
      setMessages((list) => upsert(list, saved));
      setEditingId(null);
      setMenuMessageId(null);
    }, onChanged);
  }

  async function removeMessage(message: ChatMessage, scope: 'for_me' | 'for_everyone') {
    await act(async () => {
      await deleteMessage(conversationId, message.id, scope);
      if (scope === 'for_me') setMessages((list) => list.filter((m) => m.id !== message.id));
      else setMessages((list) => upsert(list, { ...message, body: 'This message was deleted.', deleted: true }));
      setMenuMessageId(null);
    }, onChanged);
  }

  if (error) {
    return (
      <div className="flex h-full flex-col">
        <ThreadBar onBack={onBack} />
        <p role="alert" className="px-6 py-10 text-center text-sm text-muted">
          {error}
        </p>
      </div>
    );
  }
  if (!header) {
    return (
      <div className="flex h-full flex-col">
        <ThreadBar onBack={onBack} />
        <div aria-busy="true" className="flex-1 space-y-3 p-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`h-10 animate-pulse rounded-2xl bg-slate-100 ${i % 2 ? 'ml-auto w-2/3' : 'w-1/2'}`} />
          ))}
        </div>
      </div>
    );
  }

  const other = header.other;
  const lastMine = [...messages].reverse().find((m) => m.mine && !m.pending && m.kind === 'text');
  const seen = Boolean(lastMine && header.otherReadUpTo && lastMine.id <= header.otherReadUpTo);
  const purpose = purposeLabel(header.purpose);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#f8fafc]">
      {/* Header */}
      <ThreadBar onBack={onBack}>
        <Avatar src={other.avatarUrl ?? undefined} name={other.name} size={40} className="shrink-0" />
        <div className="min-w-0 flex-1">
          {other.username && !other.deleted ? (
            <Link href={`/profile/${other.username}`} className="block truncate text-[15px] font-bold text-ink hover:underline">
              {other.name}
            </Link>
          ) : (
            <p className="truncate text-[15px] font-bold text-ink">{other.name}</p>
          )}
          <p className="truncate text-xs text-muted">
            {header.online ? (
              <span className="inline-flex items-center gap-1">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#128807]" />
                Online
              </span>
            ) : purpose ? (
              `About: ${purpose}`
            ) : (
              ' '
            )}
          </p>
        </div>
        <button
          type="button"
          aria-label="Conversation options"
          onClick={() => setSheet('menu')}
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          <MoreVertical className="h-5 w-5" aria-hidden="true" />
        </button>
      </ThreadBar>

      {/* Trust strip and pinned post: compact, wrapping, never wider than the screen. */}
      {header.trust.length > 0 || header.context ? (
        <div className="space-y-2 border-b border-slate-200 bg-white px-3 py-2">
          {header.trust.length > 0 ? (
            <ul aria-label="Verified facts" className="flex flex-wrap gap-1.5">
              {header.trust.slice(0, 4).map((fact) => (
                <li
                  key={fact.kind}
                  className="inline-flex max-w-full items-center gap-1 rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[11px] font-semibold text-[#0f6b2f]"
                >
                  <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{fact.label}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {header.context ? (
            header.context.available ? (
              <Link
                href={`/post/${header.context.id}`}
                className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-[#f8fafc] px-3 py-2 text-xs hover:border-primary"
              >
                <Pin className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="shrink-0 font-semibold text-muted">From post:</span>
                <span className="min-w-0 truncate font-semibold text-ink">{header.context.title}</span>
              </Link>
            ) : (
              <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-muted">
                <Pin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                The post this conversation was about is no longer available.
              </p>
            )
          ) : null}
        </div>
      ) : null}

      {/* Messages */}
      <div
        ref={scroller}
        onScroll={(event) => {
          const el = event.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4"
        aria-live="polite"
      >
        {olderCursor ? (
          <div className="mb-3 text-center">
            <button type="button" onClick={() => void loadOlder()} className="min-h-[36px] rounded-full px-4 text-xs font-semibold text-primary hover:bg-primary-soft">
              Load earlier messages
            </button>
          </div>
        ) : null}
        <ol className="flex flex-col gap-2">
          {messages.map((m) =>
            m.kind === 'notice' ? (
              <li key={m.id} className="mx-auto max-w-[90%] rounded-xl bg-white px-3 py-2 text-center text-xs text-muted shadow-sm">
                {m.body}
              </li>
            ) : (
              <li key={m.id} className={`group relative flex max-w-[85%] flex-col gap-1 sm:max-w-[70%] ${m.mine ? 'items-end self-end' : 'items-start self-start'}`}>
                {editingId === m.id ? (
                  <div className="w-full space-y-2">
                    <textarea
                      aria-label="Edit message"
                      value={editText}
                      maxLength={2000}
                      rows={3}
                      onChange={(event) => setEditText(event.target.value)}
                      className="w-full resize-none rounded-2xl border border-primary bg-white px-3 py-2 text-[15px] leading-6 text-ink outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setEditingId(null)} className="min-h-[36px] rounded-lg px-3 text-xs font-semibold text-muted hover:bg-slate-100">Cancel</button>
                      <button type="button" disabled={!editText.trim() || busy} onClick={() => void submitEdit(m)} className="min-h-[36px] rounded-lg bg-primary px-3 text-xs font-semibold text-white disabled:opacity-50">Save</button>
                    </div>
                  </div>
                ) : (
                  <p
                    className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[15px] leading-6 [overflow-wrap:anywhere] ${
                      m.mine ? 'rounded-br-md bg-primary text-white' : 'rounded-bl-md bg-white text-ink shadow-sm'
                    } ${m.held || m.pending === 'failed' ? 'opacity-60' : ''}`}
                  >
                    {m.body}
                    {m.edited ? <span className="ml-1.5 text-[11px] font-medium opacity-70">Edited</span> : null}
                  </p>
                )}
                {m.mine && !m.deleted && !m.pending && editingId !== m.id ? (
                  <div className="relative">
                    <button
                      type="button"
                      aria-label="Message actions"
                      aria-expanded={menuMessageId === m.id}
                      onClick={() => setMenuMessageId((id) => (id === m.id ? null : m.id))}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <MoreVertical className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                    </button>
                    {menuMessageId === m.id ? (
                      <div className="absolute right-0 top-full z-10 mt-1 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white text-left text-sm shadow-lg">
                        {Date.now() - new Date(m.createdAt).getTime() <= MESSAGE_EDIT_WINDOW_MS ? (
                          <button
                            type="button"
                            onClick={() => { setEditingId(m.id); setEditText(m.body); setMenuMessageId(null); }}
                            className="flex min-h-[44px] w-full items-center gap-2 px-3 text-ink hover:bg-slate-50"
                          >
                            <Pencil className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" /> Edit
                          </button>
                        ) : null}
                        <button type="button" onClick={() => void removeMessage(m, 'for_me')} className="flex min-h-[44px] w-full items-center gap-2 px-3 text-ink hover:bg-slate-50">
                          <Trash2 className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" /> Delete for me
                        </button>
                        <button type="button" onClick={() => void removeMessage(m, 'for_everyone')} className="flex min-h-[44px] w-full items-center gap-2 px-3 text-rose-700 hover:bg-rose-50">
                          <Trash2 className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" /> Unsend for everyone
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {m.attachments?.length ? (
                  <div className="flex max-w-full flex-wrap gap-1.5">
                    {m.attachments.map((file) => (
                      <a
                        key={file.id}
                        href={chatAttachmentUrl(conversationId, file.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-[36px] max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-primary hover:border-primary"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                        <span className="max-w-[140px] truncate">{file.fileName}</span>
                      </a>
                    ))}
                  </div>
                ) : null}
                {!m.mine
                  ? m.flags
                      .filter((f) => FLAG_TEXT[f])
                      .map((f) => (
                        <p key={f} className="flex max-w-full items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] leading-4 text-amber-900">
                          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {FLAG_TEXT[f]}{' '}
                            {f === 'payment_ask' ? (
                              <button type="button" onClick={() => { setReportReason('scam'); setSheet('report'); }} className="font-semibold underline">
                                Report
                              </button>
                            ) : null}
                          </span>
                        </p>
                      ))
                  : null}
                {m.held ? (
                  <p className="text-[11px] leading-4 text-rose-700">
                    Not delivered. Phone numbers and links to other chat apps can’t be sent to young users here.
                  </p>
                ) : null}
                <span className="flex items-center gap-2 text-[10px] text-muted">
                  {m.pending === 'sending' ? 'Sending…' : m.pending === 'failed' ? (
                    <button
                      type="button"
                      onClick={() => m.clientMsgId && void deliver(m.clientMsgId, m.body)}
                      className="font-semibold text-rose-700 underline"
                    >
                      Not sent. Retry
                    </button>
                  ) : (
                    <time dateTime={m.createdAt}>{shortTime(m.createdAt)}</time>
                  )}
                  {m.mine && lastMine && m.id === lastMine.id && seen ? <span>· Seen</span> : null}
                </span>
              </li>
            ),
          )}
        </ol>
        {typing ? (
          <p role="status" className="mt-2 flex items-center gap-2 text-xs font-medium text-muted">
            <span className="flex gap-0.5" aria-hidden="true">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary [animation-delay:150ms]" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary [animation-delay:300ms]" />
            </span>
            {other.name} is typing…
          </p>
        ) : null}
      </div>

      {notice ? (
        <p role="alert" className="border-t border-rose-100 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-700">
          {notice}
        </p>
      ) : info ? (
        <p role="status" className="border-t border-emerald-100 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">
          {info}
        </p>
      ) : null}

      {/* Request states and the composer */}
      {header.state === 'request' && header.requestToMe ? (
        <div className="sticky bottom-0 space-y-2 border-t border-slate-200 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          <p className="text-sm text-ink">
            <span className="font-semibold">{other.name}</span> sent you a message request{purpose ? ` about ${purpose.toLowerCase()}` : ''}.
            Accept to reply, or send a kind “no”.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(() => acceptRequest(conversationId), () => { void load(); onChanged?.(); })}
              className="min-h-[44px] flex-1 rounded-xl bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
            >
              Accept
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setSheet('decline')}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Decline
            </button>
          </div>
        </div>
      ) : header.state === 'request' ? (
        <p className="border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-xs text-muted">
          Waiting for {other.name} to answer. You’ll get a reply either way; requests close after 14 days.
        </p>
      ) : header.state === 'declined' || header.state === 'expired' ? (
        <p className="border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-xs text-muted">
          This request is closed.
        </p>
      ) : header.canReply || header.state === 'open' ? (
        // An open thread must always offer the keypad, even if a stale policy
        // answer arrives with canReply false.
        <Composer
          conversationId={conversationId}
          onSend={(body, attachmentIds) => void deliver(newClientMsgId(), body, attachmentIds)}
          onTyping={(isTyping) => void sendTyping(conversationId, isTyping).catch(() => undefined)}
        />
      ) : (
        <p className="border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-xs text-muted">
          You can’t reply to this conversation.
        </p>
      )}

      {/* Sheets: bottom sheets on phones, small dialogs from sm up. */}
      <Sheet open={sheet === 'menu'} title="Conversation" onClose={() => setSheet(null)}>
        <div className="flex flex-col">
          <SheetAction onClick={() => void act(() => toggleMute(conversationId), () => void load())}>Mute notifications</SheetAction>
          <SheetAction onClick={() => void act(() => toggleArchive(conversationId), () => { onChanged?.(); onBack(); })}>Archive chat</SheetAction>
          <SheetAction onClick={() => setSheet('clear')}>Clear chat</SheetAction>
          <SheetAction danger onClick={() => { setReportSelected(true); setBlockSelected(false); setSheet('reportblock'); }}>Report/Block</SheetAction>
        </div>
      </Sheet>

      <Sheet open={sheet === 'clear'} title="Clear this chat?" onClose={() => setSheet(null)}>
        <p className="text-sm text-muted">The messages disappear for you only. {other.name} keeps their copy.</p>
        <SheetButtons
          busy={busy}
          confirm="Clear chat"
          onCancel={() => setSheet(null)}
          onConfirm={() => void act(() => clearChat(conversationId), () => { onChanged?.(); onBack(); })}
        />
      </Sheet>

      <Sheet open={sheet === 'block'} title={`Block ${other.name}?`} onClose={() => setSheet(null)}>
        <p className="text-sm text-muted">
          They won’t be able to message you or see your profile. They are not told. You can unblock them from their profile.
        </p>
        <SheetButtons
          busy={busy}
          danger
          confirm="Block"
          onCancel={() => setSheet(null)}
          onConfirm={() => void act(() => blockFromChat(conversationId), () => { onChanged?.(); onBack(); })}
        />
      </Sheet>

      <Sheet open={sheet === 'reportblock'} title={`Report or block ${other.name}`} onClose={() => setSheet(null)}>
        <div className="flex flex-col gap-2">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-slate-50">
            <input type="checkbox" checked={reportSelected} onChange={(e) => setReportSelected(e.target.checked)} className="h-4 w-4 accent-primary" />
            <span className="text-sm font-semibold text-ink">Report this conversation</span>
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-slate-50">
            <input type="checkbox" checked={blockSelected} onChange={(e) => setBlockSelected(e.target.checked)} className="h-4 w-4 accent-primary" />
            <span className="text-sm font-semibold text-ink">Block {other.name}</span>
          </label>
        </div>
        {reportSelected ? (
          <fieldset className="mt-2 space-y-1">
            <legend className="mb-1 text-sm text-muted">What’s wrong?</legend>
            {REPORT_REASONS.map((reason) => (
              <label key={reason.id} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-slate-50">
                <input type="radio" name="report-block-reason" value={reason.id} checked={reportReason === reason.id} onChange={() => setReportReason(reason.id)} className="h-4 w-4 accent-primary" />
                <span className="text-sm text-ink">{reason.label}</span>
              </label>
            ))}
            <textarea
              aria-label="Report details"
              value={reportNote}
              maxLength={500}
              onChange={(event) => setReportNote(event.target.value)}
              rows={2}
              placeholder="Anything to add? (optional)"
              className="mt-2 w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </fieldset>
        ) : null}
        <SheetButtons
          busy={busy}
          danger={blockSelected}
          confirm={blockSelected ? 'Report / Block' : 'Send report'}
          disabled={!reportSelected && !blockSelected}
          onCancel={() => setSheet(null)}
          onConfirm={() =>
            void act(
              async () => {
                if (reportSelected) await reportConversation(conversationId, reportReason, reportNote.trim());
                if (blockSelected) await blockFromChat(conversationId);
              },
              () => {
                setReportNote('');
                if (blockSelected) {
                  onChanged?.();
                  onBack();
                } else {
                  setInfo('Thanks. Your report was sent to our team.');
                }
              },
            )
          }
        />
      </Sheet>

      <Sheet open={sheet === 'decline'} title="Decline politely" onClose={() => setSheet(null)}>
        <p className="mb-2 text-sm text-muted">{other.name} gets a short, kind reply, so they are not left waiting.</p>
        <div className="flex flex-col">
          {DECLINE_OPTIONS.map((option) => (
            <SheetAction
              key={option.id}
              onClick={() => void act(() => declineRequest(conversationId, option.id), () => { onChanged?.(); onBack(); })}
            >
              {option.label}
            </SheetAction>
          ))}
        </div>
      </Sheet>

      <Sheet open={sheet === 'report'} title="Report this conversation" onClose={() => setSheet(null)}>
        <fieldset className="space-y-1">
          <legend className="mb-1 text-sm text-muted">What’s wrong? The recent messages are sent to our team with your report.</legend>
          {REPORT_REASONS.map((reason) => (
            <label key={reason.id} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-slate-50">
              <input
                type="radio"
                name="report-reason"
                value={reason.id}
                checked={reportReason === reason.id}
                onChange={() => setReportReason(reason.id)}
                className="h-4 w-4 accent-[var(--color-primary,#3525cd)]"
              />
              <span className="text-sm text-ink">{reason.label}</span>
            </label>
          ))}
        </fieldset>
        <label className="mt-2 block text-xs font-semibold text-muted" htmlFor="report-note">
          Anything to add? (optional)
        </label>
        <textarea
          id="report-note"
          value={reportNote}
          maxLength={500}
          onChange={(event) => setReportNote(event.target.value)}
          rows={3}
          className="mt-1 w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm"
        />
        <SheetButtons
          busy={busy}
          confirm="Send report"
          onCancel={() => setSheet(null)}
          onConfirm={() =>
            void act(() => reportConversation(conversationId, reportReason, reportNote.trim()), () => {
              setReportNote('');
              setInfo('Thanks. Your report was sent to our team.');
            })
          }
        />
      </Sheet>
    </div>
  );
}

/** The thread's top bar; the back button shows on phones only (the list sits beside it from md up). */
function ThreadBar({ onBack, children }: { onBack: () => void; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-[60px] items-center gap-2 border-b border-slate-200 bg-white px-2 py-2 md:px-4">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back to conversations"
        className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary md:hidden"
      >
        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
      </button>
      {children}
    </div>
  );
}

function SheetAction({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[48px] w-full rounded-lg px-3 text-left text-[15px] font-medium hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
        danger ? 'text-rose-700' : 'text-ink'
      }`}
    >
      {children}
    </button>
  );
}

function SheetButtons({
  busy,
  confirm,
  danger,
  disabled,
  onCancel,
  onConfirm,
}: {
  busy: boolean;
  confirm: string;
  danger?: boolean;
  disabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="mt-4 flex gap-2">
      <button type="button" onClick={onCancel} className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700">
        Cancel
      </button>
      <button
        type="button"
        disabled={busy || disabled}
        onClick={onConfirm}
        className={`min-h-[44px] flex-1 rounded-xl text-sm font-semibold text-white disabled:opacity-60 ${danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-primary hover:bg-primary-hover'}`}
      >
        {confirm}
      </button>
    </div>
  );
}
