"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { deletePost } from "@/features/post/api";
import { displayMessage } from "@/shared/api-client/user-message";

/**
 * The "⋯" post options on a feed card, for the post's own author only (the
 * server's `mine`; the feed sends no role, so an admin delete needs a flag
 * from the server first):
 *
 *   Edit          opens the editor on the post (role-neutral wording, so it
 *                 reads right on a job, an internship or a research post)
 *   Delete Post   asks first — "Are you sure you want to delete this post?
 *                 This action cannot be undone." — then deletes
 *
 * Deleting goes through `onDelete` when the feed passes it (the feed removes
 * the card at once and puts it back if the server refuses), and straight to
 * the API otherwise. The menu and the dialog sit above the card's stretched
 * title link and never open the post.
 *
 * The menu itself is drawn in a portal on the body, next to its button: the
 * card clips its own corners, and the card's other rows (the mentor pill, the
 * "Team Project" badge) sit right under the button - a menu drawn inside the
 * card was cut off by the card's edge and painted under that badge.
 */
export default function PostOptionsMenu({
  postId,
  postTitle,
  onDelete,
}: {
  postId: string;
  postTitle: string;
  /** The feed's optimistic delete; resolves after the server answered. */
  onDelete?: (id: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const menuId = useId();
  const titleId = useId();
  const textId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const firstItem = useRef<HTMLAnchorElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  // Puts the menu right under its button, or above it when there is no room
  // below. It follows the button while the page scrolls.
  const place = useCallback(() => {
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect || typeof window === 'undefined') return;
    const width = 176; // w-44
    const height = 92; // the two items and the menu's own padding
    const gap = 6;
    const left = Math.min(Math.max(8, rect.right - width), Math.max(8, window.innerWidth - width - 8));
    const below = rect.bottom + gap;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - gap) : below;
    setMenuPos((prev) => (prev && prev.top === top && prev.left === left ? prev : { top, left }));
  }, []);

  // The menu closes on Escape and on any click outside it.
  useEffect(() => {
    if (!open) return;
    place();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!wrapper.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const onMove = () => place();
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open, place]);

  // The menu opens on the first item, once it is on the page.
  useEffect(() => {
    if (open && menuPos) firstItem.current?.focus();
  }, [open, menuPos]);

  // The dialog starts on Cancel (the safe choice) and Escape cancels it.
  useEffect(() => {
    if (!confirming) return;
    cancelButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleting) {
        event.stopPropagation();
        setConfirming(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [confirming, deleting]);

  async function confirmDelete() {
    setDeleting(true);
    setError(null);
    if (onDelete) {
      // The feed takes the card out now and reports a refusal itself.
      setConfirming(false);
      await onDelete(postId);
      return;
    }
    try {
      await deletePost(postId);
      setConfirming(false);
    } catch (e) {
      setError(displayMessage(e, "The post could not be deleted. Try again."));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div ref={wrapper} className="relative z-10" onClick={(event) => event.stopPropagation()}>
      <button
        ref={trigger}
        type="button"
        aria-label="Post options"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#565e74] transition-colors hover:bg-[#F1F5F9] hover:text-[#0b1c30] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>

      {open && menuPos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label="Post options"
              style={{ top: menuPos.top, left: menuPos.left }}
              className="fixed z-[80] w-44 overflow-hidden rounded-xl border border-[#c3ceec] bg-white py-1 shadow-[0_12px_32px_rgba(15,23,42,0.20)]"
              onClick={(event) => event.stopPropagation()}
            >
              <Link
                ref={firstItem}
                role="menuitem"
                href={`/create?draft=${postId}`}
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-3.5 py-2 text-[13px] font-semibold text-[#0b1c30] hover:bg-[#F8FAFC] focus:bg-[#F8FAFC] focus:outline-none"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#565e74]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
                </svg>
                Edit
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  setError(null);
                  setConfirming(true);
                }}
                className="flex w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-left text-[13px] font-semibold text-rose-600 hover:bg-rose-50 focus:bg-rose-50 focus:outline-none"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
                </svg>
                Delete Post
              </button>
            </div>,
            document.body,
          )
        : null}

      {confirming && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
              <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={textId}
                className="w-full max-w-sm rounded-2xl border border-[#c3ceec] bg-white p-5 shadow-2xl"
              >
                <h2 id={titleId} className="font-heading text-base font-bold text-[#0b1c30]">
                  Delete this post?
                </h2>
                <p id={textId} className="mt-1.5 text-sm leading-6 text-[#464555]">
                  Are you sure you want to delete this post? This action cannot be undone.
                </p>
                <p className="mt-1 truncate text-xs font-medium text-[#565e74]">“{postTitle}”</p>
                {error ? (
                  <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {error}
                  </p>
                ) : null}
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    ref={cancelButton}
                    type="button"
                    disabled={deleting}
                    onClick={() => {
                      setConfirming(false);
                      trigger.current?.focus();
                    }}
                    className="min-h-[40px] cursor-pointer rounded-xl border border-[#c3ceec] bg-white px-4 text-sm font-semibold text-[#0b1c30] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void confirmDelete()}
                    className="min-h-[40px] cursor-pointer rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {deleting ? "Deleting…" : "Delete post"}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
