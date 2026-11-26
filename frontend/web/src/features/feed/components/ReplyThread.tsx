"use client";

import { useEffect, useId, useRef, useState } from "react";

import {
  addReply,
  COMMENT_MAX,
  deleteComment,
  fetchReplies,
  type PostComment,
} from "@/features/feed/api/engagement";
import { formatDateTime } from "@/shared/utils/preferences";
import VerifiedTick from "@/shared/ui/VerifiedTick";

/**
 * The replies under one top-level review: a "Reply" action, a "View N
 * replies" toggle, the replies themselves (20 at a time) and a reply box.
 * Threads are one level deep: replying to a reply files it under the same
 * review, which the server enforces too.
 *
 * `compact` is the feed card's small type; the post page uses the full size.
 */
export default function ReplyThread({
  postId,
  comment,
  compact = false,
  onTotalChange,
}: {
  postId: string;
  comment: PostComment;
  compact?: boolean;
  /** +1 for a reply posted, -1 for one deleted, so the post's count stays true. */
  onTotalChange?: (delta: number) => void;
}) {
  const [count, setCount] = useState(comment.replyCount);
  const [replies, setReplies] = useState<PostComment[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [composing, setComposing] = useState<{ to: string } | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const boxId = useId();

  useEffect(() => setCount(comment.replyCount), [comment.replyCount]);
  useEffect(() => {
    if (composing) box.current?.focus();
  }, [composing]);

  const small = compact ? "text-[11px]" : "text-xs";
  const link = `cursor-pointer font-semibold text-[#3525cd] hover:underline disabled:opacity-60 ${small}`;

  async function load(more = false) {
    setLoading(true);
    setError(null);
    try {
      const page = await fetchReplies(postId, comment.id, more ? cursor : null);
      setReplies((current) => {
        const base = more ? current ?? [] : [];
        const seen = new Set(base.map((r) => r.id));
        return [...base, ...page.comments.filter((r) => !seen.has(r.id))];
      });
      setCursor(page.nextCursor);
    } catch {
      setError("Replies could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && replies === null) void load();
  }

  function startReply(to: string) {
    setComposing({ to });
    if (!open && count > 0) {
      setOpen(true);
      if (replies === null) void load();
    }
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const created = await addReply(postId, comment.id, body);
      setReplies((current) => [...(current ?? []), created]);
      setCount((n) => n + 1);
      setOpen(true);
      setText("");
      setComposing(null);
      onTotalChange?.(1);
    } catch {
      setError("Your reply was not posted. Try again.");
    } finally {
      setSending(false);
    }
  }

  async function remove(id: string) {
    try {
      await deleteComment(postId, id);
      setReplies((current) => (current ?? []).filter((r) => r.id !== id));
      setCount((n) => Math.max(0, n - 1));
      onTotalChange?.(-1);
    } catch {
      setError("That reply could not be deleted.");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={link} onClick={() => startReply(comment.mine ? "your review" : comment.author.displayName)}>
          Reply<span className="sr-only"> to {comment.author.displayName}</span>
        </button>
        {count > 0 ? (
          <button type="button" className={link} aria-expanded={open} onClick={toggle}>
            {open ? "Hide replies" : `View ${count} ${count === 1 ? "reply" : "replies"}`}
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="flex flex-col gap-2 border-l-2 border-[#c3ceec] pl-3">
          {replies === null && loading ? <p className={`${small} text-[#565e74]`}>Loading replies…</p> : null}
          {(replies ?? []).length > 0 ? (
            <ul className="flex flex-col gap-2" aria-label={`Replies to ${comment.author.displayName}`}>
              {(replies ?? []).map((r) => (
                <li key={r.id} className={`flex flex-col gap-1 rounded-lg bg-white ${compact ? "p-2" : "p-2.5"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1">
                      <span className={`truncate font-bold text-[#0b1c30] ${small}`}>{r.mine ? "You" : r.author.displayName}</span>
                      {r.author.verified ? <VerifiedTick /> : null}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <time dateTime={r.createdAt} className={`${small} text-[#565e74]`}>
                        {formatDateTime(r.createdAt)}
                      </time>
                      {r.mine ? (
                        <button type="button" onClick={() => void remove(r.id)} className={`cursor-pointer font-semibold text-rose-600 hover:underline ${small}`}>
                          Delete<span className="sr-only"> reply</span>
                        </button>
                      ) : null}
                    </span>
                  </div>
                  <p className={`break-words whitespace-pre-line leading-5 text-[#464555] ${compact ? "text-[11px]" : "text-[13px]"}`}>{r.body}</p>
                  <button type="button" className={`self-start ${link}`} onClick={() => startReply(r.mine ? "yourself" : r.author.displayName)}>
                    Reply<span className="sr-only"> to {r.author.displayName}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {cursor ? (
            <button type="button" className={`self-start ${link}`} disabled={loading} onClick={() => void load(true)}>
              {loading ? "Loading…" : "Show more replies"}
            </button>
          ) : null}
        </div>
      ) : null}

      {composing ? (
        <form onSubmit={send} className="flex flex-col gap-1.5">
          <label htmlFor={boxId} className="sr-only">
            Reply to {composing.to}
          </label>
          <textarea
            id={boxId}
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={COMMENT_MAX}
            rows={2}
            placeholder={`Reply to ${composing.to}…`}
            className={`w-full resize-none rounded-lg bg-white p-2 text-[#0b1c30] outline-none ring-1 ring-[#E2E8F0] placeholder:text-[#565e74] focus:ring-2 focus:ring-[#4f46e5] ${compact ? "text-[11px]" : "text-[13px]"}`}
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setComposing(null);
                setText("");
              }}
              className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold text-[#565e74] hover:bg-slate-100 ${small}`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending || text.trim() === ""}
              className={`cursor-pointer rounded-lg bg-[#3525cd] px-3 py-1 font-semibold text-white hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50 ${small}`}
            >
              {sending ? "Posting…" : "Post reply"}
            </button>
          </div>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className={`${small} font-medium text-rose-700`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
