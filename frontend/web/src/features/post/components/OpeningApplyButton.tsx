"use client";

import { useEffect, useState } from "react";

import { applyToPost } from "@/features/feed/api/engagement";

/** Only these two post types take applications (the server refuses the rest). */
export const isOpening = (postType: string) => postType === "job_opening" || postType === "internship_opening";

/**
 * The one-click Apply of a job or internship opening posted by an individual,
 * the same on the feed card and on the post's own page. It tells the post's
 * author that this person is interested (the server stores one application per
 * person per post, status "submitted", and notifies both sides once). After it
 * has gone through it is dimmed and asks for nothing more; a failure leaves it
 * clickable and says so.
 *
 * Organisation and institution posts use ApplyButton instead (the full
 * application with the resume and a note); this renders nothing there, nothing
 * on any other post type, and nothing on the reader's own post.
 */
export default function OpeningApplyButton({
  postId,
  postType,
  accountType,
  mine,
  applied,
}: {
  postId: string;
  postType: string;
  /** Who posted it: only an individual's opening takes the one-click Apply. */
  accountType: string;
  /** True on the reader's own post: no one applies to their own opening. */
  mine?: boolean;
  /** The server already holds this reader's application. */
  applied?: boolean;
}) {
  const [state, setState] = useState({ applied: applied === true, busy: false, sent: false, error: false });
  useEffect(() => setState((s) => ({ ...s, applied: s.applied || applied === true })), [applied]);

  if (!isOpening(postType) || accountType !== "individual" || mine === true) return null;

  const apply = async () => {
    if (state.busy || state.applied) return;
    setState((s) => ({ ...s, busy: true, error: false }));
    try {
      const answer = await applyToPost(postId);
      setState({ applied: true, busy: false, sent: !answer.alreadyApplied, error: false });
    } catch {
      setState((s) => ({ ...s, busy: false, error: true }));
    }
  };

  return (
    <div className="flex shrink-0 items-center gap-2">
      {state.error ? (
        <span role="status" className="text-xs font-medium text-[#b42318]">
          That did not go through. Try again.
        </span>
      ) : null}
      {state.sent ? (
        <span role="status" className="text-xs font-medium text-[#128807]">
          Application request sent
        </span>
      ) : null}
      <button
        type="button"
        onClick={() => void apply()}
        disabled={state.busy || state.applied}
        aria-pressed={state.applied}
        aria-label={state.applied ? "Applied" : "Apply"}
        className={`relative z-10 inline-flex min-h-[32px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#c3ceec] px-3 py-1.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed ${
          state.applied
            ? "bg-[#F1F5F9] text-[#565e74] opacity-60"
            : "bg-white text-[#0b1c30] hover:border-[#b8b3ff] hover:text-[#3525cd]"
        }`}
      >
        {state.applied ? "Applied" : "Apply"}
      </button>
    </div>
  );
}
