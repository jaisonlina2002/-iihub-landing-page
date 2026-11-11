"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  addComment,
  COMMENT_MAX,
  deleteComment,
  fetchComments,
  type PostComment,
} from "@/lib/api/engagement";
import { formatDateTime } from "@/lib/preferences";
import { SkeletonAvatar, SkeletonLine, SkeletonRegion } from '@/components/ui/Skeleton';

function when(iso: string): string {
  return formatDateTime(iso);
}

/** The comments under one post: read them, write one, delete your own. */
export default function CommentThread({
  postId,
  onCount,
  inputRef,
}: {
  postId: string;
  /** Told the new total whenever a comment is added or removed. */
  onCount?: (count: number) => void;
  inputRef?: React.RefObject<HTMLTextAreaElement>;
}) {
  const [comments, setComments] = useState<PostComment[] | null>(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const localRef = useRef<HTMLTextAreaElement>(null);
  const ref = inputRef ?? localRef;

  const load = useCallback(async () => {
    try {
      const list = await fetchComments(postId);
      setComments(list);
      setError("");
    } catch {
      setError("Reviews could not be loaded.");
    }
  }, [postId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    try {
      const created = await addComment(postId, body);
      const next = [...(comments ?? []), created];
      setComments(next);
      setText("");
      onCount?.(next.length);
    } catch {
      setError("Your review was not posted. Try again.");
    } finally {
      setSending(false);
    }
  }

  async function remove(id: string) {
    try {
      await deleteComment(postId, id);
      const next = (comments ?? []).filter((c) => c.id !== id);
      setComments(next);
      onCount?.(next.length);
    } catch {
      setError("That review could not be deleted.");
    }
  }

  return (
    <section id="comments" aria-labelledby="comments-heading" className="flex flex-col gap-4">
      <div className="border-b border-[#E2E8F0] pb-2">
        <h2 id="comments-heading" className="inline-flex items-center gap-1.5 text-sm font-bold text-[#3525cd]">
          Public Reviews
          {comments ? <span className="rounded-full bg-[#3525cd]/10 px-2 py-0.5 tabular-nums text-[11px] text-[#3525cd]">{comments.length}</span> : null}
        </h2>
      </div>

      {error ? <p role="alert" className="text-sm font-medium text-rose-700">{error}</p> : null}

      {comments === null && !error ? (
        <SkeletonRegion label="Loading reviews…" testId="comments-skeleton">
          <ul className="flex flex-col gap-3.5">
            {[0, 1].map((i) => (
              <li key={i} className="flex gap-3">
                <SkeletonAvatar size={36} />
                <div className="flex-1 space-y-1.5">
                  <SkeletonLine className="h-3.5 w-1/3" />
                  <SkeletonLine soft className="h-3 w-full" />
                  <SkeletonLine soft className="h-3 w-2/3" />
                </div>
              </li>
            ))}
          </ul>
        </SkeletonRegion>
      ) : comments && comments.length === 0 ? (
        <p className="text-sm text-[#565e74]">No reviews yet. Be the first.</p>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {(comments ?? []).map((c) => (
            <li key={c.id} className="flex flex-col gap-2 rounded-xl bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {c.author.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.author.avatarUrl} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1E1B4B] text-[11px] font-bold text-white">
                      {c.author.displayName.trim().slice(0, 2).toUpperCase() || "·"}
                    </span>
                  )}
                  <span className="truncate text-sm font-bold text-[#0b1c30]">{c.author.displayName}</span>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <time dateTime={c.createdAt} className="text-[13px] text-[#565e74]">{when(c.createdAt)}</time>
                  {c.mine ? (
                    <button type="button" onClick={() => void remove(c.id)} className="cursor-pointer text-xs font-semibold text-rose-600 hover:underline">
                      Delete
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="break-words whitespace-pre-line text-[13px] leading-5 text-[#464555]">{c.body}</p>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={send} className="flex flex-col gap-2 pt-2">
        <label htmlFor="comment-input" className="sr-only">Write a review</label>
        <textarea
          id="comment-input"
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={COMMENT_MAX}
          rows={3}
          placeholder="Add a review or a technical question…"
          className="w-full resize-none rounded-xl bg-[#F8FAFC] p-3 text-[13px] text-[#0b1c30] outline-none transition-colors placeholder:text-[#565e74] focus:bg-white focus:ring-2 focus:ring-[#4f46e5]"
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-[#565e74]">{text.length}/{COMMENT_MAX}</span>
          <button
            type="submit"
            disabled={sending || text.trim() === ""}
            className="cursor-pointer rounded-lg bg-[#3525cd] px-4 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? "Posting…" : "Post review"}
          </button>
        </div>
      </form>
    </section>
  );
}
