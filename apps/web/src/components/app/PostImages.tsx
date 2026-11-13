"use client";

import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { attachmentUrl } from "@/lib/api/feed";

export interface PostImage {
  id: string;
  fileName: string;
}

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/**
 * A post's pictures, always whole. Nothing is cropped or stretched: every
 * image keeps its own aspect ratio (object-contain) and is never wider than
 * the post.
 *
 *   one picture    at its natural shape, up to the post's width, and never
 *                  taller than most of the screen
 *   two or more    a grid of equal tiles, each showing its whole picture on a
 *                  soft background; four or more show four, the last with "+N"
 *
 * Any picture opens the full-size viewer: the original file at its real size
 * (scaled down only to fit the screen), arrow keys or buttons to move between
 * pictures, Escape to close, and a link to open the original in a new tab.
 *
 * The images are served by the attachments endpoint, which only ever returns a
 * file whose virus scan has passed and which the reader may see.
 */
export default function PostImages({ postId, images, title }: { postId: string; images: PostImage[]; title?: string | null }) {
  const [open, setOpen] = useState<number | null>(null);
  if (images.length === 0) return null;
  const label = (index: number) =>
    images.length > 1 ? `Picture ${index + 1} of ${images.length}: ${images[index]!.fileName}` : images[index]!.fileName;

  if (images.length === 1) {
    const image = images[0]!;
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(0)}
          data-testid="post-images"
          aria-label={`View ${image.fileName} full size`}
          className={`relative z-10 flex w-full cursor-zoom-in justify-center overflow-hidden rounded-xl bg-[#F1F5F9] ${FOCUS}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={attachmentUrl(postId, image.id)}
            alt={title ? `${title}: ${image.fileName}` : image.fileName}
            loading="lazy"
            decoding="async"
            className="block h-auto max-h-[min(75vh,720px)] w-auto max-w-full object-contain"
          />
        </button>
        {open !== null ? <Lightbox postId={postId} images={images} start={open} onClose={() => setOpen(null)} /> : null}
      </>
    );
  }

  const shown = images.slice(0, 4);
  const extra = images.length - shown.length;
  return (
    <>
      <ul data-testid="post-images" className="relative z-10 grid grid-cols-2 gap-1.5 overflow-hidden rounded-xl">
        {shown.map((image, index) => (
          <li key={image.id} className={shown.length === 3 && index === 0 ? "col-span-2" : ""}>
            <button
              type="button"
              onClick={() => setOpen(index)}
              aria-label={`View ${label(index)} full size`}
              className={`relative flex w-full cursor-zoom-in items-center justify-center bg-[#F1F5F9] ${
                shown.length === 3 && index === 0 ? "aspect-[16/9]" : "aspect-square"
              } ${FOCUS}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={attachmentUrl(postId, image.id)}
                alt={image.fileName}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-contain"
              />
              {index === shown.length - 1 && extra > 0 ? (
                <span className="absolute inset-0 flex items-center justify-center bg-[#0F172A]/55 text-2xl font-bold text-white">
                  +{extra}
                  <span className="sr-only"> more pictures</span>
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
      {open !== null ? <Lightbox postId={postId} images={images} start={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/** The full-size viewer, over the whole page. */
function Lightbox({ postId, images, start, onClose }: { postId: string; images: PostImage[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start);
  const closeRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const many = images.length > 1;
  const image = images[index]!;
  const go = useCallback((step: number) => setIndex((i) => (i + step + images.length) % images.length), [images.length]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    // Captured before anything else on the page (the post modal under it also
    // listens for Escape and Tab), so these keys act on the viewer only.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      } else if (event.key === "ArrowRight" && many) {
        event.stopPropagation();
        go(1);
      } else if (event.key === "ArrowLeft" && many) {
        event.stopPropagation();
        go(-1);
      } else if (event.key === "Tab") {
        // Keep focus on the viewer's own controls.
        event.stopPropagation();
        const controls = Array.from(boxRef.current?.querySelectorAll<HTMLElement>("a[href], button") ?? []);
        if (controls.length === 0) return;
        const at = controls.indexOf(document.activeElement as HTMLElement);
        const next = event.shiftKey ? (at <= 0 ? controls.length - 1 : at - 1) : at === controls.length - 1 ? 0 : at + 1;
        event.preventDefault();
        controls[next]?.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [go, many, onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-modal="true"
      aria-label={many ? `Picture ${index + 1} of ${images.length}` : "Picture"}
      className="fixed inset-0 z-[100] flex flex-col bg-[#0F172A]/95"
      onClick={(event) => {
        // Clicks stay in the viewer (it is portalled, but React still bubbles to the card).
        event.stopPropagation();
        // A click on the dark area closes; a click on the picture or a button does not.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-white">
        <span className="min-w-0 truncate" title={image.fileName}>
          {many ? <span className="mr-2 tabular-nums text-slate-300">{index + 1} / {images.length}</span> : null}
          {image.fileName}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <a
            href={attachmentUrl(postId, image.id)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-10 items-center gap-1.5 rounded-lg px-3 font-semibold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Open original</span>
            <span className="sr-only sm:hidden">Open original</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4 sm:px-16"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={image.id}
          src={attachmentUrl(postId, image.id)}
          alt={image.fileName}
          className="max-h-full max-w-full object-contain"
        />
        {many ? (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Previous picture"
              className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:left-4"
            >
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Next picture"
              className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:right-4"
            >
              <ChevronRight className="h-6 w-6" aria-hidden="true" />
            </button>
          </>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
