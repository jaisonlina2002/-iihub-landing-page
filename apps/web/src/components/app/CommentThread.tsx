"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  addComment,
  COMMENT_MAX,
  deleteComment,
  fetchCommentPage,
  fetchReplies,
  type PostComment,
} from "@/lib/api/engagement";
import { displayMessage } from "@/lib/api/user-message";
import { formatDateTime } from "@/lib/preferences";
import { SkeletonAvatar, SkeletonLine, SkeletonRegion } from "@/components/ui/Skeleton";

import ReplyThread from "./ReplyThread";

function when(iso: string): string {
  return formatDateTime(iso);
}

/** Reviews plus their replies: the number the post's own count shows. */
function totalOf(list: PostComment[], replies: Record<string, number>): number {
  return list.reduce((sum, c) => sum + 1 + (replies[c.id] ?? 0), 0);
}

/** The comments under one post: read them, write one, reply, delete your own. */
export default function CommentThread({
  postId,
  onCount,
  inputRef,
  total,
}: {
  postId: string;
  /** Told the post's new comment total (replies included) whenever one is added or removed. */
  onCount?: (count: number) => void;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** The post's comment total when the thread opened, replies included. */
  total?: number;
}) {
  const [roots, setRoots] = useState<PostComment[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [threads, setThreads] = useState<Record<string, Thread>>({});
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  // Live reply count per review, so the header and onCount include replies.
  const [replyCounts, setReplyCounts] = useState<Record<string, number>>({});
  const localRef = useRef<HTMLTextAreaElement>(null);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const ref = inputRef ?? localRef;

  const bump = (delta: number) => {
    count.current = Math.max(0, count.current + delta);
    onCount?.(count.current);
  };

  const thread = (rootId: string): Thread => threads[rootId] ?? EMPTY_THREAD;
  const patchThread = (rootId: string, patch: Partial<Thread>) =>
    setThreads((all) => ({ ...all, [rootId]: { ...(all[rootId] ?? EMPTY_THREAD), ...patch } }));

  const load = useCallback(async () => {
    try {
      const list = await fetchComments(postId);
      setComments(list);
      setReplyCounts(Object.fromEntries(list.map((c) => [c.id, c.replyCount ?? 0])));
      setError("");
    } catch (e) {
      setError(displayMessage(e, "Reviews could not be loaded."));
    }
  }, [postId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await fetchCommentPage(postId, nextCursor);
      setRoots((list) => [...(list ?? []), ...page.comments.filter((c) => !(list ?? []).some((x) => x.id === c.id))]);
      setNextCursor(page.nextCursor);
    } catch (e) {
      setError(displayMessage(e, "More reviews could not be loaded."));
    } finally {
      setLoadingMore(false);
    }
  }

  async function loadReplies(rootId: string, cursor: string | null) {
    patchThread(rootId, { loading: true, error: "", open: true });
    try {
      const page = await fetchReplies(postId, rootId, cursor);
      setThreads((all) => {
        const current = all[rootId] ?? EMPTY_THREAD;
        const seen = new Set(current.replies.map((r) => r.id));
        return {
          ...all,
          [rootId]: {
            ...current,
            open: true,
            loaded: true,
            loading: false,
            replies: [...current.replies, ...page.comments.filter((r) => !seen.has(r.id))],
            nextCursor: page.nextCursor,
          },
        };
      });
    } catch (e) {
      patchThread(rootId, { loading: false, error: displayMessage(e, "Replies could not be loaded.") });
    }
  }

  function toggleReplies(root: PostComment) {
    const t = thread(root.id);
    if (t.open) {
      patchThread(root.id, { open: false });
      return;
    }
    if (t.loaded) patchThread(root.id, { open: true });
    else void loadReplies(root.id, null);
  }

  function startReply(root: PostComment, to: PostComment) {
    setTarget({ rootId: root.id, parentId: to.id, username: to.author.username, displayName: to.author.displayName });
    setReplyError("");
    setReplyText((current) => current || (to.author.username && !to.mine ? `@${to.author.username} ` : ""));
    // Show the conversation the reply will join, then put the cursor in the box.
    if (!thread(root.id).open && root.replyCount > 0) void loadReplies(root.id, null);
    requestAnimationFrame(() => replyRef.current?.focus());
  }

  function cancelReply() {
    setTarget(null);
    setReplyText("");
    setReplyError("");
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    try {
      const created = await addComment(postId, body);
      setRoots((list) => [...(list ?? []), created]);
      setText("");
      onCount?.(totalOf(next, replyCounts));
    } catch {
      setError("Your review was not posted. Try again.");
    } finally {
      setSending(false);
    }
  }

  async function sendReply(event: React.FormEvent) {
    event.preventDefault();
    if (!target) return;
    const body = replyText.trim();
    if (!body || replySending) return;
    setReplySending(true);
    setReplyError("");
    try {
      await deleteComment(postId, id);
      // The server hides a review's replies with it.
      const next = (comments ?? []).filter((c) => c.id !== id);
      setComments(next);
      onCount?.(totalOf(next, replyCounts));
    } catch {
      setError("That review could not be deleted.");
    }
  }

  function onReplies(commentId: string, delta: number) {
    const counts = { ...replyCounts, [commentId]: Math.max(0, (replyCounts[commentId] ?? 0) + delta) };
    setReplyCounts(counts);
    onCount?.(totalOf(comments ?? [], counts));
  }

  return (
    <section id="comments" aria-labelledby="comments-heading" className="flex flex-col gap-4">
      <div className="border-b border-[#E2E8F0] pb-2">
        <h2 id="comments-heading" className="inline-flex items-center gap-1.5 text-sm font-bold text-primary">
          Public Reviews
          {comments ? <span className="rounded-full bg-[#3525cd]/10 px-2 py-0.5 tabular-nums text-[11px] text-[#3525cd]">{totalOf(comments, replyCounts)}</span> : null}
        </h2>
      </div>

      {error ? <p role="alert" className="text-sm font-medium text-rose-700">{error}</p> : null}

      {roots === null && !error ? (
        <SkeletonRegion label="Loading reviews…" testId="comments-skeleton">
          <ul className="flex flex-col gap-3.5">
            {[0, 1].map((i) => (
              <li key={i} className="flex gap-3">
                <SkeletonAvatar size={32} />
                <div className="flex-1 space-y-1.5">
                  <SkeletonLine className="h-3.5 w-1/3" />
                  <SkeletonLine soft className="h-3 w-full" />
                  <SkeletonLine soft className="h-3 w-2/3" />
                </div>
              </li>
            ))}
          </ul>
        </SkeletonRegion>
      ) : roots && roots.length === 0 ? (
        <p className="text-sm text-muted">No reviews yet. Be the first.</p>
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
              <ReplyThread postId={postId} comment={c} onTotalChange={(delta) => onReplies(c.id, delta)} />
            </li>
          ))}
        </ul>
      )}

      {nextCursor ? (
        <button
          type="button"
          onClick={() => void loadMore()}
          disabled={loadingMore}
          className={`w-fit cursor-pointer text-sm font-semibold text-primary hover:underline disabled:opacity-60 ${FOCUS}`}
        >
          {loadingMore ? "Loading…" : "Load more reviews"}
        </button>
      ) : null}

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
          className="w-full resize-none rounded-xl bg-[#F8FAFC] p-3 text-[13px] text-ink outline-none transition-colors placeholder:text-muted focus:bg-white focus:ring-2 focus:ring-[#4f46e5]"
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted">{text.length}/{COMMENT_MAX}</span>
          <button
            type="submit"
            disabled={sending || text.trim() === ""}
            className="cursor-pointer rounded-lg bg-primary px-4 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? "Posting…" : "Post review"}
          </button>
        </div>
      </form>
    </section>
  );
}
