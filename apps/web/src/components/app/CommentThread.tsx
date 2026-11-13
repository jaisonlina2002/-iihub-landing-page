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

import MentionText from "./MentionText";
import UserLink from "./UserLink";

/** One conversation's replies as far as they have been read. */
interface Thread {
  open: boolean;
  replies: PostComment[];
  nextCursor: string | null;
  loaded: boolean;
  loading: boolean;
  error: string;
}

const EMPTY_THREAD: Thread = { open: false, replies: [], nextCursor: null, loaded: false, loading: false, error: "" };

/** Who the open reply box answers. */
interface ReplyTarget {
  rootId: string;
  parentId: string;
  username: string | null;
  displayName: string;
}

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function Avatar({ comment, size }: { comment: PostComment; size: "sm" | "md" }) {
  const box = size === "md" ? "h-8 w-8 text-xs" : "h-6 w-6 text-[10px]";
  if (comment.deleted) {
    return <span aria-hidden="true" className={`${box} shrink-0 rounded-full bg-slate-200`} />;
  }
  if (comment.author.avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img loading="lazy" decoding="async" src={comment.author.avatarUrl} alt="" className={`${box} shrink-0 rounded-full object-cover`} />
    );
  }
  return (
    <span aria-hidden="true" className={`${box} flex shrink-0 items-center justify-center rounded-full bg-[#1E1B4B] font-bold text-white`}>
      {comment.author.displayName.trim().slice(0, 2).toUpperCase() || "·"}
    </span>
  );
}

/**
 * The comments under one post, threaded the way Instagram does it: each
 * top-level comment with its replies indented underneath, behind a
 * "View N replies" / "Hide replies" toggle. Replying to a reply stays in the
 * same conversation and shows "Replying to @username", so threads never
 * indent past one level and stay readable on a phone. Names and confirmed
 * @mentions open the person's profile. Everything is read in pages.
 */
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
  const [target, setTarget] = useState<ReplyTarget | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replySending, setReplySending] = useState(false);
  const [replyError, setReplyError] = useState("");
  const count = useRef(total ?? 0);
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
      const page = await fetchCommentPage(postId);
      setRoots(page.comments);
      setNextCursor(page.nextCursor);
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
      bump(1);
    } catch (e) {
      setError(displayMessage(e, "Your review was not posted. Please try again."));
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
      const created = await addComment(postId, body, target.parentId);
      const rootId = created.rootId ?? target.rootId;
      setThreads((all) => {
        const current = all[rootId] ?? EMPTY_THREAD;
        return { ...all, [rootId]: { ...current, open: true, replies: [...current.replies, created] } };
      });
      setRoots((list) => (list ?? []).map((r) => (r.id === rootId ? { ...r, replyCount: r.replyCount + 1 } : r)));
      bump(1);
      cancelReply();
    } catch (e) {
      setReplyError(displayMessage(e, "Your reply was not posted. Please try again."));
    } finally {
      setReplySending(false);
    }
  }

  async function remove(comment: PostComment, rootId: string | null) {
    try {
      await deleteComment(postId, comment.id);
      bump(-1);
      if (rootId) {
        patchThread(rootId, { replies: thread(rootId).replies.filter((r) => r.id !== comment.id) });
        setRoots((list) => (list ?? []).map((r) => (r.id === rootId ? { ...r, replyCount: Math.max(0, r.replyCount - 1) } : r)));
      } else {
        // A comment with replies stays as the head of its conversation.
        setRoots((list) =>
          (list ?? []).flatMap((r) =>
            r.id !== comment.id
              ? [r]
              : r.replyCount > 0
                ? [{ ...r, deleted: true, mine: false, body: "", mentions: [], author: { displayName: "Deleted review", avatarUrl: null, username: null } }]
                : [],
          ),
        );
      }
      if (target?.parentId === comment.id) cancelReply();
    } catch (e) {
      setError(displayMessage(e, "That review could not be deleted. Please try again."));
    }
  }

  /** One comment or reply: name, time, words, and its Reply / Delete actions. */
  function renderItem(comment: PostComment, root: PostComment, isReply: boolean) {
    return (
      <article key={comment.id} id={`comment-${comment.id}`} aria-label={`Review by ${comment.author.displayName}`} className="flex gap-2.5">
        <Avatar comment={comment} size={isReply ? "sm" : "md"} />
        <div className="min-w-0 flex-1">
          <div className={`rounded-2xl px-3.5 py-2.5 ${comment.deleted ? "bg-slate-50" : "bg-[#F8FAFC]"}`}>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              {comment.deleted ? (
                <span className="text-[13px] italic text-muted">This review was deleted.</span>
              ) : (
                <>
                  <UserLink username={comment.author.username} className="text-sm font-bold text-ink">
                    {comment.author.displayName}
                  </UserLink>
                  {comment.author.username ? (
                    <span className="min-w-0 break-all text-xs text-muted">@{comment.author.username}</span>
                  ) : null}
                </>
              )}
            </div>
            {isReply && comment.replyTo ? (
              <p className="mt-0.5 text-xs text-muted">
                Replying to{" "}
                <UserLink username={comment.replyTo.username} className="font-semibold text-primary">
                  @{comment.replyTo.username}
                </UserLink>
              </p>
            ) : null}
            {comment.deleted ? null : (
              <p className="mt-1 break-words whitespace-pre-line text-[13px] leading-5 text-[#464555]">
                <MentionText text={comment.body} mentions={comment.mentions} />
              </p>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 px-3.5 text-xs text-muted">
            <time dateTime={comment.createdAt}>{formatDateTime(comment.createdAt)}</time>
            {comment.deleted ? null : (
              <button
                type="button"
                onClick={() => startReply(root, comment)}
                aria-label={`Reply to ${comment.author.displayName}`}
                className={`min-h-[32px] cursor-pointer font-semibold text-ink hover:text-primary ${FOCUS}`}
              >
                Reply
              </button>
            )}
            {comment.mine ? (
              <button
                type="button"
                onClick={() => void remove(comment, isReply ? root.id : null)}
                className={`min-h-[32px] cursor-pointer font-semibold text-rose-600 hover:underline ${FOCUS}`}
              >
                Delete
              </button>
            ) : null}
          </div>
        </div>
      </article>
    );
  }

  return (
    <section id="comments" aria-labelledby="comments-heading" className="flex flex-col gap-4">
      <div className="border-b border-[#E2E8F0] pb-2">
        <h2 id="comments-heading" className="inline-flex items-center gap-1.5 text-sm font-bold text-primary">
          Public Reviews
          {roots ? (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 tabular-nums text-xs text-primary">
              {Math.max(count.current, roots.filter((r) => !r.deleted).length)}
            </span>
          ) : null}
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
        <ul className="flex flex-col gap-4">
          {(roots ?? []).map((root) => {
            const t = thread(root.id);
            const replyBoxHere = target?.rootId === root.id;
            const shown = t.replies.length;
            return (
              <li key={root.id} className="flex flex-col gap-2">
                {renderItem(root, root, false)}

                {root.replyCount > 0 || shown > 0 || replyBoxHere ? (
                  // Replies hang under their comment, joined to it by a thin line.
                  <div className="ml-4 flex flex-col gap-2.5 border-l-2 border-[#E2E8F0] pl-3 sm:ml-[18px] sm:pl-4">
                    {root.replyCount > 0 || shown > 0 ? (
                      <button
                        type="button"
                        onClick={() => toggleReplies(root)}
                        aria-expanded={t.open}
                        aria-controls={`replies-${root.id}`}
                        className={`flex min-h-[32px] w-fit cursor-pointer items-center gap-2 text-xs font-semibold text-muted hover:text-ink ${FOCUS}`}
                      >
                        <span aria-hidden="true" className="h-px w-6 bg-[#CBD5E1]" />
                        {t.open
                          ? "Hide replies"
                          : `View ${Math.max(root.replyCount, shown)} ${Math.max(root.replyCount, shown) === 1 ? "reply" : "replies"}`}
                      </button>
                    ) : null}

                    {t.open ? (
                      <div id={`replies-${root.id}`} className="flex flex-col gap-2.5">
                        {t.replies.map((reply) => renderItem(reply, root, true))}
                        {t.loading ? (
                          <SkeletonRegion label="Loading replies…">
                            <div className="flex gap-2.5">
                              <SkeletonAvatar size={24} />
                              <SkeletonLine soft className="h-3 w-1/2" />
                            </div>
                          </SkeletonRegion>
                        ) : null}
                        {t.error ? (
                          <p role="alert" className="text-xs font-medium text-rose-700">
                            {t.error}{" "}
                            <button type="button" onClick={() => void loadReplies(root.id, t.nextCursor)} className={`font-semibold underline ${FOCUS}`}>
                              Try again
                            </button>
                          </p>
                        ) : null}
                        {t.nextCursor && !t.loading ? (
                          <button
                            type="button"
                            onClick={() => void loadReplies(root.id, t.nextCursor)}
                            className={`min-h-[32px] w-fit cursor-pointer text-xs font-semibold text-primary hover:underline ${FOCUS}`}
                          >
                            View more replies
                          </button>
                        ) : null}
                      </div>
                    ) : null}

                    {replyBoxHere && target ? (
                      <form onSubmit={sendReply} className="flex flex-col gap-2" aria-label={`Reply to ${target.displayName}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                          <span className="min-w-0 break-all">
                            Replying to{" "}
                            <strong className="font-semibold text-ink">
                              {target.username ? `@${target.username}` : target.displayName}
                            </strong>
                          </span>
                          <button type="button" onClick={cancelReply} className={`min-h-[32px] cursor-pointer font-semibold text-ink hover:underline ${FOCUS}`}>
                            Cancel
                          </button>
                        </div>
                        <label htmlFor={`reply-input-${root.id}`} className="sr-only">
                          Write a reply
                        </label>
                        <textarea
                          id={`reply-input-${root.id}`}
                          ref={replyRef}
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") cancelReply();
                          }}
                          maxLength={COMMENT_MAX}
                          rows={2}
                          placeholder="Write a reply…"
                          className="w-full resize-none rounded-xl bg-[#F8FAFC] p-3 text-[13px] text-ink outline-none transition-colors placeholder:text-muted focus:bg-white focus:ring-2 focus:ring-[#4f46e5]"
                        />
                        {replyError ? <p role="alert" className="text-xs font-medium text-rose-700">{replyError}</p> : null}
                        <div className="flex items-center justify-end gap-3">
                          <button
                            type="submit"
                            disabled={replySending || replyText.trim() === ""}
                            className="cursor-pointer rounded-lg bg-primary px-4 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {replySending ? "Posting…" : "Reply"}
                          </button>
                        </div>
                      </form>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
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
