"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { fetchPostDetail, type DetailState, type PostStats } from "@/lib/api/engagement";

import PostDetailPanel from "./PostDetailPanel";
import { PostListSkeleton } from './FeedSkeleton';

/**
 * A post opened as a card over the feed, laid out like the design's post
 * modal (780px wide, a fixed header and footer, the middle scrolls): the whole
 * text, every field and the comments, without leaving the feed or losing its
 * place. Escape, the close button or a click outside closes it; the page
 * behind does not scroll while it is open. The same view exists as a page at
 * /post/:id for shared links.
 */
export default function PostModal({
  postId,
  focusComment,
  onClose,
  onStats,
}: {
  postId: string;
  /** Open with the cursor in the comment box. */
  focusComment?: boolean;
  onClose: () => void;
  /** Told the fresh counts, so the card behind the modal can match. */
  onStats?: (postId: string, stats: PostStats) => void;
}) {
  const [state, setState] = useState<DetailState | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<Element | null>(null);
  const latest = useRef<PostStats | null>(null);

  useEffect(() => {
    let live = true;
    setState(null);
    latest.current = null;
    void fetchPostDetail(postId).then((s) => {
      if (live) setState(s);
    });
    return () => {
      live = false;
    };
  }, [postId]);

  // Lock the page behind, close on Escape, keep Tab inside, give focus back.
  useEffect(() => {
    opener.current = document.activeElement;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const items = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), textarea, input, [tabindex]:not([tabindex="-1"])'),
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, [onClose]);

  // Focus goes to the close button as soon as there is one (loading, error or the post).
  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>('[aria-label="Close post"]')?.focus();
  }, [state]);

  const ready = state?.status === "ready";
  useEffect(() => {
    if (ready && focusComment) {
      document.getElementById("modal-comments")?.scrollIntoView({ block: "start" });
      input.current?.focus({ preventScroll: true });
    }
  }, [ready, focusComment]);

  const closeButton = (
    <button
      type="button"
      onClick={onClose}
      aria-label="Close post"
      className="ml-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#F8FAFC] text-[#0b1c30] transition-colors hover:bg-[#e5eeff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
    >
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#1E1B4B]/60 p-3 backdrop-blur-sm sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      data-testid="post-modal"
    >
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label="Post" className="w-full max-w-[780px]">
        {state === null ? (
          <div className="flex flex-col gap-4 rounded-2xl bg-white p-6 shadow-xl" data-testid="post-loading">
            <div className="flex">{closeButton}</div>
            <PostListSkeleton count={1} label="Loading the post…" testId="post-modal-skeleton" />
          </div>
        ) : state.status === "ready" ? (
          <PostDetailPanel
            scrollBody
            post={state.post}
            onClose={onClose}
            commentsId="modal-comments"
            inputRef={input}
            onStats={(s) => {
              latest.current = s;
              onStats?.(postId, s);
            }}
            onCommentCount={(n) => onStats?.(postId, { ...(latest.current ?? state.post.stats), comments: n })}
          />
        ) : (
          <div className="flex flex-col gap-3 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex">{closeButton}</div>
            {state.status === "missing" ? (
              <div role="alert" className="text-center">
                <p className="font-bold text-slate-800">This post is not available.</p>
                <p className="mt-1 text-sm text-slate-500">It may have been removed, or it is still a draft.</p>
              </div>
            ) : state.status === "expired" ? (
              <div role="alert" className="text-center text-sm text-amber-800">
                <p className="font-bold">Your session has ended.</p>
                <Link href="/login" className="mt-1 inline-block font-semibold underline">Log in again</Link>
              </div>
            ) : (
              <div role="alert" className="text-center text-sm text-rose-700">{state.message}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
