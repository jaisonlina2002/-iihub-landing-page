"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import AppShell from "@/components/app/AppShell";
import PostDetailPanel from "@/components/app/PostDetailPanel";
import { PostSkeleton } from "@/components/app/PageSkeletons";
import { fetchPostDetail, type DetailState } from "@/lib/api/engagement";

/**
 * One published post in full: the whole text, every field the author filled
 * in, and the comments. Opened by clicking a post in the feed, or from a
 * shared link (/post/:id).
 */
export default function PostPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  const [state, setState] = useState<DetailState | null>(null);
  const [, setCount] = useState<number | null>(null);
  // Bumped by "Try again", so the post is read once more (with its skeleton).
  const [attempt, setAttempt] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let live = true;
    setState(null);
    void fetchPostDetail(id).then((s) => {
      if (live) setState(s);
    });
    return () => {
      live = false;
    };
  }, [id, attempt]);

  return (
    <AppShell>
      <div className="mx-auto max-w-[780px] space-y-5 px-4 py-6">
        <Link href="/feed" className="inline-flex min-h-[40px] items-center gap-1 text-sm font-semibold text-[#3525cd] hover:underline">
          <span aria-hidden="true">←</span> Back to feed
        </Link>

        {state === null ? (
          <PostSkeleton />
        ) : state.status === "missing" ? (
          <div role="alert" className="rounded-2xl bg-white p-6 text-center shadow-sm">
            <p className="font-bold text-slate-800">This post is not available.</p>
            <p className="mt-1 text-sm text-slate-500">It may have been removed, or it is still a draft.</p>
          </div>
        ) : state.status === "expired" ? (
          <div role="alert" className="rounded-2xl bg-amber-50 p-6 text-center text-sm text-amber-800 shadow-sm">
            <p className="font-bold">Your session has ended.</p>
            <Link href="/login" className="mt-1 inline-block font-semibold underline">Log in again</Link>
          </div>
        ) : state.status === "error" ? (
          <div role="alert" className="rounded-2xl bg-rose-50 p-6 text-center text-sm text-rose-700 shadow-sm">
            <p>{state.message}</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-1 min-h-[36px] cursor-pointer font-semibold underline">
              Try again
            </button>
          </div>
        ) : (
          <>
            <PostDetailPanel
              post={state.post}
              commentsId="comments-block"
              inputRef={input}
              onCommentCount={setCount}
            />
          </>
        )}
      </div>
    </AppShell>
  );
}
