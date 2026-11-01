"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { NO_STATS, setLike, setReshare, type PostStats } from "@/lib/api/engagement";

/**
 * Like, comment, share and reshare under a post. Like and reshare answer at
 * once (the number moves before the server replies and is corrected by what
 * it says, or put back if the call fails). Share uses the phone's share sheet
 * when there is one and copies the link otherwise.
 *
 * The buttons sit above the card's stretched link (z-10) so pressing one
 * never opens the post.
 */

const PATHS = {
  heart: "M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2 0 3.6 1 5.4 3 1.8-2 3.4-3 5.4-3 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z",
  chat: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  repeat: "M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3",
  share: "M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13",
} as const;

function Ico({ d, filled }: { d: string; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function postUrl(id: string): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/post/${id}`;
}

export default function EngagementBar({
  postId,
  title,
  initial,
  onCommentClick,
  onStats,
  variant = "bar",
  connectLabel,
}: {
  postId: string;
  title: string;
  initial?: PostStats;
  /** Used instead of a link on the detail page itself. */
  onCommentClick?: () => void;
  onStats?: (stats: PostStats) => void;
  /** "bar": counts and four labelled buttons (the feed). "icons": a compact row of icon buttons (the post's footer). */
  variant?: "bar" | "icons";
  /** When set, a primary "Connect" CTA is shown on the right of the bar (org/institution posts). */
  connectLabel?: string;
}) {
  const [stats, setStats] = useState<PostStats>(initial ?? NO_STATS);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function say(message: string) {
    setNote(message);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(""), 2500);
  }

  async function toggle(kind: "like" | "reshare") {
    if (busy) return;
    const before = stats;
    const on = kind === "like" ? !before.liked : !before.reshared;
    const delta = on ? 1 : -1;
    setBusy(true);
    setStats(
      kind === "like"
        ? { ...before, liked: on, likes: Math.max(0, before.likes + delta) }
        : { ...before, reshared: on, reshares: Math.max(0, before.reshares + delta) },
    );
    try {
      const fresh = await (kind === "like" ? setLike(postId, on) : setReshare(postId, on));
      setStats(fresh);
      onStats?.(fresh);
      if (kind === "reshare") say(on ? "Reshared" : "Reshare removed");
    } catch {
      setStats(before);
      say("That did not go through. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    const url = postUrl(postId);
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      say("Link copied");
    } catch (error) {
      // Closing the share sheet is not an error.
      if ((error as { name?: string } | null)?.name === "AbortError") return;
      say("Could not share. Copy the link from the address bar.");
    }
  }

  const commentLabel = `Comment${stats.comments ? `, ${stats.comments}` : ""}`;
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const summary = [
    stats.likes > 0 ? plural(stats.likes, "like") : "",
    stats.comments > 0 ? plural(stats.comments, "comment") : "",
    stats.reshares > 0 ? plural(stats.reshares, "reshare") : "",
  ].filter(Boolean);

  if (variant === "icons") {
    const chip =
      "relative z-10 inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#F8FAFC] px-3 text-sm font-semibold text-[#565e74] transition-colors hover:bg-[#e5eeff] hover:text-[#0b1c30] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]";
    return (
      <div className="flex items-center gap-2" data-testid="engagement-bar">
        <span role="status" aria-live="polite" className="mr-1 text-xs font-medium text-[#565e74]">
          {note}
        </span>
        <button type="button" onClick={() => void toggle("like")} aria-pressed={stats.liked} aria-label={`Like, ${stats.likes}`} title="Like" className={`${chip} ${stats.liked ? "!bg-[#fff1f2] !text-[#e11d48]" : ""}`}>
          <Ico d={PATHS.heart} filled={stats.liked} />
          <span aria-hidden="true">{stats.likes}</span>
        </button>
        {onCommentClick ? (
          <button type="button" onClick={onCommentClick} aria-label={commentLabel} title="Comment" className={chip}>
            <Ico d={PATHS.chat} />
            <span aria-hidden="true">{stats.comments}</span>
          </button>
        ) : null}
        <button type="button" onClick={() => void toggle("reshare")} aria-pressed={stats.reshared} aria-label={`Reshare, ${stats.reshares}`} title="Reshare" className={`${chip} ${stats.reshared ? "!bg-[#ECFDF5] !text-[#128807]" : ""}`}>
          <Ico d={PATHS.repeat} />
          <span aria-hidden="true">{stats.reshares}</span>
        </button>
        <button type="button" onClick={() => void share()} aria-label="Share" title="Share" className={chip}>
          <Ico d={PATHS.share} />
        </button>
      </div>
    );
  }

  return (
    <div data-testid="engagement-bar">
      <div className="flex items-center justify-between px-4 sm:px-6 pt-1 text-xs text-[#565e74]">
        <span data-testid="engagement-summary">{summary.join(" · ")}</span>
        <span role="status" aria-live="polite" className="relative z-10 font-medium text-[#3525cd]">
          {note}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => void toggle("like")}
            aria-pressed={stats.liked}
            aria-label={`Like, ${stats.likes}`}
            className={`relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-60 ${
              stats.liked
                ? "bg-[#eff4ff] text-[#3525cd] border border-[#c7d2fe]"
                : "bg-[#F8FAFC] hover:bg-[#eff4ff] text-[#475569] hover:text-[#3525cd] border border-[#E2E8F0]/70"
            }`}
          >
            <Ico d={PATHS.heart} filled={stats.liked} />
            <span>{stats.liked ? "Endorsed" : "Endorse"}</span>
            {stats.likes > 0 ? (
              <span className="font-mono text-xs opacity-90">({stats.likes})</span>
            ) : null}
          </button>

          {onCommentClick ? (
            <button
              type="button"
              onClick={onCommentClick}
              aria-label={commentLabel}
              className="relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-[13px] font-semibold bg-[#F8FAFC] hover:bg-[#eff4ff] text-[#475569] hover:text-[#0b1c30] border border-[#E2E8F0]/70 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
            >
              <Ico d={PATHS.chat} />
              <span>Discuss</span>
              {stats.comments > 0 ? (
                <span className="font-mono text-xs opacity-90">({stats.comments})</span>
              ) : null}
            </button>
          ) : (
            <Link
              href={`/post/${postId}#comments`}
              aria-label={commentLabel}
              className="relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-[13px] font-semibold bg-[#F8FAFC] hover:bg-[#eff4ff] text-[#475569] hover:text-[#0b1c30] border border-[#E2E8F0]/70 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
            >
              <Ico d={PATHS.chat} />
              <span>Discuss</span>
              {stats.comments > 0 ? (
                <span className="font-mono text-xs opacity-90">({stats.comments})</span>
              ) : null}
            </Link>
          )}

          <button
            type="button"
            onClick={() => void toggle("reshare")}
            aria-pressed={stats.reshared}
            aria-label={`Reshare, ${stats.reshares}`}
            className={`relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-60 ${
              stats.reshared
                ? "bg-[#ECFDF5] text-[#128807] border border-[#A7F3D0]"
                : "bg-[#F8FAFC] hover:bg-[#ECFDF5] text-[#475569] hover:text-[#128807] border border-[#E2E8F0]/70"
            }`}
          >
            <Ico d={PATHS.repeat} />
            <span>{stats.reshared ? "Reshared" : "Reshare"}</span>
            {stats.reshares > 0 ? (
              <span className="font-mono text-xs opacity-90">({stats.reshares})</span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => void share()}
            aria-label="Share"
            title="Share"
            className="relative z-10 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs sm:text-[13px] font-semibold bg-[#F8FAFC] hover:bg-[#eff4ff] text-[#475569] hover:text-[#0b1c30] border border-[#E2E8F0]/70 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
          >
            <Ico d={PATHS.share} />
            <span className="hidden sm:inline">Share</span>
          </button>
        </div>
        {connectLabel ? (
          <a
            href="#connect"
            className="relative z-10 flex shrink-0 items-center gap-1.5 rounded-xl bg-[#3525cd] px-4 py-1.5 text-xs sm:text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-[#2b1ea8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
          >
            {connectLabel}
          </a>
        ) : null}
      </div>
    </div>
  );
}
