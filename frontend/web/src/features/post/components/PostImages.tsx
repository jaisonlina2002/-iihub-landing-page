"use client";

import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { attachmentUrl } from "@/features/feed/api/feed";

export interface PostImage {
  id: string;
  fileName: string;
  /** A post picture's own display link (media host); attachments have none and use the attachments endpoint. */
  src?: string;
  /** Responsive display sizes for the picture in the post. */
  srcSet?: string;
  /** The picture's rendered width, so the browser picks the right srcSet entry. */
  sizes?: string;
  /** Larger size for the full-size viewer, when there is one. */
  fullSrc?: string;
  /** Alt text the author wrote, read by screen readers. */
  alt?: string | null;
  /** Caption shown under the picture. */
  caption?: string | null;
}

const srcOf = (postId: string, image: PostImage) => image.src ?? attachmentUrl(postId, image.id);
const fullOf = (postId: string, image: PostImage) => image.fullSrc ?? image.src ?? attachmentUrl(postId, image.id);
const altOf = (image: PostImage) => image.alt || image.caption || image.fileName;

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/**
 * A post's pictures, always whole. Nothing is cropped or stretched: every
 * image keeps its own aspect ratio (object-contain) and is never wider than
 * the post.
 *
 *   one picture    at its natural shape, up to the post's width, and never
 *                  taller than most of the screen
 *   two or more    a carousel: one picture at a time, each at its own shape on
 *                  a soft background, with arrows, dots and a swipe on a
 *                  touch screen. The frame is as tall as the tallest picture
 *                  (capped like a single one), so the post never jumps while
 *                  the reader moves through them.
 *
 * Any picture opens the full-size viewer: the original file at its real size
 * (scaled down only to fit the screen), arrow keys or buttons to move between
 * pictures, Escape to close, and a link to open the original in a new tab.
 *
 * The images are served by the attachments endpoint, which only ever returns a
 * file whose virus scan has passed and which the reader may see.
 */
export default function PostImages({
  postId,
  images,
  title,
  priority = false,
}: {
  postId: string;
  images: PostImage[];
  title?: string | null;
  priority?: boolean;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [slide, setSlide] = useState(0);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [retryCount, setRetryCount] = useState<Record<string, number>>({});
  const swipeFrom = useRef<number | null>(null);
  if (images.length === 0) return null;
  const label = (index: number) =>
    images.length > 1 ? `Picture ${index + 1} of ${images.length}: ${images[index]!.fileName}` : images[index]!.fileName;

  if (images.length === 1) {
    const image = images[0]!;
    const isLoaded = Boolean(loaded[image.id]);
    const isFailed = Boolean(failed[image.id]);
    const retries = retryCount[image.id] ?? 0;
    const imgSrc = retries > 0 ? `${srcOf(postId, image)}${srcOf(postId, image).includes("?") ? "&" : "?"}retry=${retries}` : srcOf(postId, image);
    return (
      <>
        {isFailed ? (
          <div
            data-testid="post-images"
            className="flex min-h-[140px] w-full flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-center"
          >
            <p className="text-xs font-medium text-muted">Could not load picture.</p>
            <button
              type="button"
              onClick={() => {
                setFailed((prev) => ({ ...prev, [image.id]: false }));
                setRetryCount((prev) => ({ ...prev, [image.id]: retries + 1 }));
              }}
              className="min-h-[36px] cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-slate-50"
            >
              Retry
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(0)}
            data-testid="post-images"
            aria-label={`View ${image.fileName} full size`}
            className={`relative z-10 flex w-full cursor-zoom-in justify-center overflow-hidden rounded-xl bg-[#F1F5F9] ${!isLoaded ? "min-h-[160px]" : ""} ${FOCUS}`}
          >
            {!isLoaded ? <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-slate-200/70" /> : null}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imgSrc}
              srcSet={image.srcSet}
              sizes={image.sizes}
              alt={image.alt ? image.alt : title ? `${title}: ${altOf(image)}` : altOf(image)}
              loading={priority ? "eager" : "lazy"}
              fetchPriority={priority ? "high" : "auto"}
              decoding="async"
              onLoad={() => setLoaded((prev) => ({ ...prev, [image.id]: true }))}
              onError={() => setFailed((prev) => ({ ...prev, [image.id]: true }))}
              className="relative block h-auto max-h-[min(75vh,720px)] w-auto max-w-full object-contain"
            />
          </button>
        )}
        {open !== null ? <Lightbox postId={postId} images={images} start={open} onClose={() => setOpen(null)} /> : null}
      </>
    );
  }

  // Two or more pictures: a carousel. The frame takes the height of the
  // tallest picture (each one capped like a single picture), so the post
  // keeps the size the pictures ask for and does not jump between slides.
  const current = Math.min(slide, images.length - 1);
  const go = (step: number) => setSlide((i) => (i + step + images.length) % images.length);
  return (
    <div
      data-testid="post-images"
      className="relative z-10"
      onTouchStart={(event) => {
        swipeFrom.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const from = swipeFrom.current;
        swipeFrom.current = null;
        const to = event.changedTouches[0]?.clientX;
        if (from === null || to === undefined) return;
        const delta = to - from;
        // A tap is not a swipe; only a real drag moves the carousel.
        if (Math.abs(delta) < 40) return;
        go(delta < 0 ? 1 : -1);
      }}
    >
      <div
        role="group"
        aria-roledescription="carousel"
        aria-label="Pictures"
        className="relative overflow-hidden rounded-xl bg-[#F1F5F9]"
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") {
            event.preventDefault();
            go(1);
          } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            go(-1);
          }
        }}
      >
        <div
          className="flex transition-transform duration-300 ease-out motion-reduce:transition-none"
          style={{ transform: `translateX(-${current * 100}%)` }}
        >
          {images.map((image, index) => (
            <div key={image.id} className="flex w-full shrink-0 items-center justify-center">
              <button
                type="button"
                onClick={() => setOpen(index)}
                aria-label={`View ${label(index)} full size`}
                tabIndex={index === current ? 0 : -1}
                className={`flex w-full cursor-zoom-in items-center justify-center ${FOCUS}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={srcOf(postId, image)}
                  srcSet={image.srcSet}
                  sizes={image.sizes}
                  alt={altOf(image)}
                  loading="lazy"
                  decoding="async"
                  className="block h-auto max-h-[min(75vh,720px)] w-auto max-w-full object-contain"
                />
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => go(-1)}
          aria-label="Previous picture"
          className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-[#0b1c30] shadow-md transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => go(1)}
          aria-label="Next picture"
          className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-[#0b1c30] shadow-md transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-1.5 flex items-center justify-center gap-1.5" role="group" aria-label="Choose a picture">
        {images.map((image, index) => (
          <button
            key={image.id}
            type="button"
            onClick={() => setSlide(index)}
            aria-label={`Go to picture ${index + 1} of ${images.length}`}
            aria-current={index === current}
            className={`h-1.5 w-1.5 cursor-pointer rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
              index === current ? "bg-primary" : "bg-[#c3ceec] hover:bg-[#9aa7cf]"
            }`}
          />
        ))}
      </div>

      {open !== null ? <Lightbox postId={postId} images={images} start={open} onClose={() => setOpen(null)} /> : null}
    </div>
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
            href={fullOf(postId, image)}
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
          src={fullOf(postId, image)}
          alt={altOf(image)}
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
