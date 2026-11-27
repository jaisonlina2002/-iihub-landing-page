'use client';

import Link from 'next/link';
import { MessageSquare, Pin } from 'lucide-react';
import { useEffect, useId, useState } from 'react';

import { getErrorMessage } from '@/shared/api-client/client';
import {
  fetchCanMessage,
  MESSAGE_MAX,
  newClientMsgId,
  PURPOSES,
  REQUEST_ASK_MAX,
  startConversation,
  type CanMessage,
  type Purpose,
} from '@/features/messaging/api/messaging';
import Sheet from './Sheet';

const BUTTON =
  'inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold text-ink transition-colors hover:bg-[#f4f7ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60';
const ICON_BUTTON =
  'inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-white text-ink transition-colors hover:bg-[#f4f7ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/**
 * The profile's Message button. The server decides (canMessage, the one rule):
 *   refuse   - not drawn at all (blocked, under 18 / unknown age and not
 *              connected, they allow connections only...). Never a button
 *              that then fails.
 *   open     - a chat: opens the existing thread, or a box for the first message
 *   request  - a structured request: what it is about + a short ask; the
 *              person accepts or sends a polite "no" (never silence)
 * The box is a bottom sheet on phones (thumb-friendly) and a dialog from sm up.
 */
export default function MessageButton({
  userId,
  name,
  contextPostId,
  iconOnly = false,
  href,
  contextLabel,
}: {
  /** A person's account id. Entity pages have no person id and pass `href`. */
  userId?: string;
  name: string;
  /** Pin the post this conversation is about (a thread started from a post). */
  contextPostId?: string;
  /** Compact icon for a profile panel's action row. */
  iconOnly?: boolean;
  /** Fallback for an entity profile: open the messaging flow itself. */
  href?: string;
  /** Source post shown while composing and pinned to the thread on send. */
  contextLabel?: string;
}) {
  const [can, setCan] = useState<CanMessage | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchCanMessage(userId)
      .then((answer) => !cancelled && setCan(answer))
      .catch(() => !cancelled && setCan(null));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Entity pages (organisations/institutions) are not a person in the DM
  // service, so their icon opens the existing messaging flow instead.
  if (!userId) {
    return href ? (
      <Link href={href} className={iconOnly ? ICON_BUTTON : BUTTON} aria-label={`Message ${name}`} data-testid="message-button">
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        {iconOnly ? null : 'Message'}
      </Link>
    ) : null;
  }

  if (!can || can.mode === 'refuse') return null;

  // A thread already exists and is open: just go there.
  if (can.conversationId && can.state === 'open') {
    return (
      <Link href={`/messages?c=${can.conversationId}`} className={iconOnly ? ICON_BUTTON : BUTTON} aria-label={iconOnly ? `Message ${name}` : undefined} data-testid="message-button">
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        {iconOnly ? null : 'Message'}
      </Link>
    );
  }
  // My request is waiting: say so instead of offering a second one.
  if (can.conversationId && can.state === 'request') {
    return (
      <Link href={`/messages?c=${can.conversationId}`} className={iconOnly ? ICON_BUTTON : BUTTON} aria-label={iconOnly ? `Request sent to ${name}` : undefined} data-testid="message-button">
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        {iconOnly ? null : 'Request sent'}
      </Link>
    );
  }
  if (can.conversationId && can.state === 'declined') return null;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={iconOnly ? ICON_BUTTON : BUTTON} aria-label={iconOnly ? `Message ${name}` : undefined} data-testid="message-button">
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        {iconOnly ? null : can.mode === 'request' ? 'Send a request' : 'Message'}
      </button>
      <NewMessageSheet
        open={open}
        onClose={() => setOpen(false)}
        userId={userId}
        name={name}
        can={can}
        contextPostId={contextPostId}
        contextLabel={contextLabel}
        onSent={(conversationId) => window.location.assign(`/messages?c=${conversationId}`)}
      />
    </>
  );
}

function NewMessageSheet({
  open,
  onClose,
  userId,
  name,
  can,
  contextPostId,
  contextLabel,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  name: string;
  can: CanMessage;
  contextPostId?: string;
  contextLabel?: string;
  onSent: (conversationId: string) => void;
}) {
  const isRequest = can.mode === 'request';
  const max = isRequest ? REQUEST_ASK_MAX : MESSAGE_MAX;
  const [purpose, setPurpose] = useState<Purpose | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One id for this send, kept across retries so a resend is never a duplicate.
  const [clientMsgId, setClientMsgId] = useState(newClientMsgId);
  const fieldId = useId();
  const replyWindow = can.replyWindow;
  const full = Boolean(replyWindow && replyWindow.slotsLeft <= 0);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !body.trim() || (isRequest && !purpose)) return;
    setBusy(true);
    setError(null);
    try {
      const result = await startConversation({
        userId,
        clientMsgId,
        body: body.trim(),
        purpose: isRequest ? (purpose ?? undefined) : undefined,
        contextPostId,
      });
      setBody('');
      setClientMsgId(newClientMsgId());
      onClose();
      onSent(result.conversationId);
    } catch (cause) {
      setError(getErrorMessage(cause) || 'Your message was not sent. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={isRequest ? `Message request to ${name}` : `Message ${name}`}>
      <form onSubmit={(event) => void submit(event)} className="space-y-3">
        {contextLabel ? (
          <p className="flex min-w-0 items-center gap-2 rounded-lg border border-[#c7d2fe] bg-[#eef2ff] px-2.5 py-2 text-xs text-primary">
            <Pin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span className="shrink-0 font-semibold">From post:</span>
            <span className="min-w-0 truncate font-medium">{contextLabel}</span>
          </p>
        ) : null}
        {isRequest ? (
          <>
            <p className="text-sm text-muted">
              You’re not connected, so this goes as a request. {name} can accept it or send a short, kind reply, so you won’t
              be left waiting. Requests close after 14 days.
            </p>
            {replyWindow ? (
              <p className={`rounded-lg px-3 py-2 text-xs font-medium ${full ? 'bg-amber-50 text-amber-900' : 'bg-primary-soft text-primary'}`}>
                {full
                  ? `All ${replyWindow.weeklySlots} request slots are taken this week. They open again on ${new Date(replyWindow.opensAgain ?? '').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}.`
                  : `Usually replies within ${replyWindow.replyDays} day${replyWindow.replyDays === 1 ? '' : 's'} · ${replyWindow.slotsLeft} of ${replyWindow.weeklySlots} request slots left this week`}
              </p>
            ) : null}
            <fieldset>
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">What is it about?</legend>
              <div className="flex flex-wrap gap-2">
                {PURPOSES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={purpose === p.id}
                    onClick={() => setPurpose(p.id)}
                    className={`min-h-[40px] rounded-full border px-3.5 text-sm font-medium transition-colors ${
                      purpose === p.id ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white text-ink hover:border-primary'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        ) : null}
        <div>
          <label htmlFor={fieldId} className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
            {isRequest ? 'Your short ask' : 'Message'}
          </label>
          <textarea
            id={fieldId}
            value={body}
            maxLength={max}
            rows={isRequest ? 4 : 3}
            onChange={(event) => setBody(event.target.value)}
            placeholder={isRequest ? 'Say who you are and what you’d like help with, in a few lines.' : 'Write a message…'}
            className="w-full resize-none rounded-xl border border-slate-200 bg-[#f8fafc] px-3 py-2.5 text-[15px] leading-6 text-ink outline-none focus:border-primary focus:bg-white"
          />
          <p className="mt-1 text-right text-[11px] tabular-nums text-muted">
            {body.length}/{max}
          </p>
        </div>
        <p className="text-[11px] leading-4 text-muted">
          Only {name} sees your messages. We don’t use them for ads.{' '}
          <Link href="/privacy" className="font-semibold text-primary underline">
            Privacy
          </Link>
        </p>
        {error ? (
          <p role="alert" className="text-sm font-medium text-rose-700">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy || full || !body.trim() || (isRequest && !purpose)}
          className="min-h-[48px] w-full rounded-xl bg-primary text-[15px] font-semibold text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Sending…' : isRequest ? 'Send request' : 'Send'}
        </button>
      </form>
    </Sheet>
  );
}
