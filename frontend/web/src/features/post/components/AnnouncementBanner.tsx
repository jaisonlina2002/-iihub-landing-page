'use client';

import { ArrowRight, ChevronLeft, ChevronRight, Megaphone, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { relationshipLabel } from '@/features/organization/api/associations';
import { fetchPostDetail, type PostDetail } from '@/features/feed/api/engagement';
import { fetchUnreadAnnouncements, markNotificationRead, type NotificationItem } from '@/features/notification/api/notifications';

/** At most this many announcements in the slider; the rest wait in the notifications. */
export const BANNER_LIMIT = 3;
/** Time each slide stays before the next one, when there are several. */
export const SLIDE_INTERVAL_MS = 6000;

/** "For: Current student, Alumni", or every confirmed association. */
export function audienceLine(audience: readonly string[] | undefined): string {
  if (!audience || audience.length === 0) return 'For everyone confirmed with this institution';
  return `For: ${audience.map(relationshipLabel).join(', ')}`;
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

type Slide = { note: NotificationItem; post: PostDetail };

/**
 * The institution announcement slider at the top of the home feed (Institution
 * Workspace step 4), like a shop's offer banner. A person whose institution
 * chose "Notify my students" has unread college_announcement notifications;
 * each is one slide. A slide stays on every visit until the person closes it
 * (✕) or opens it: both mark that notification read on the server, so it is
 * gone on every device. Several slides rotate on their own, pausing while the
 * pointer or keyboard is on the banner, and never move for people who ask for
 * reduced motion.
 */
export default function AnnouncementBanner() {
  const router = useRouter();
  const [slides, setSlides] = useState<Slide[]>([]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Unread announcements and the post behind each, once per feed visit.
  useEffect(() => {
    Promise.resolve()
      .then(() => fetchUnreadAnnouncements(BANNER_LIMIT))
      .then(async (items) => {
        const notes = items.filter((n) => n.entityType === 'post' && n.entityId).slice(0, BANNER_LIMIT);
        const loaded = await Promise.all(
          notes.map(async (note) => {
            const state = await fetchPostDetail(note.entityId!);
            if (state.status === 'ready') return { note, post: state.post };
            // Deleted since: nothing to show, so it is settled quietly.
            if (state.status === 'missing') void markNotificationRead(note.id).catch(() => undefined);
            return null;
          }),
        );
        if (alive.current) setSlides(loaded.filter((s): s is Slide => s !== null));
      })
      .catch(() => {
        // No banner is better than an error box: the bell still has them.
      });
  }, []);

  const count = slides.length;
  const go = useCallback((step: number) => setIndex((i) => (count === 0 ? 0 : (i + step + count) % count)), [count]);

  // Rotate on its own when there is more than one slide.
  useEffect(() => {
    if (count < 2 || paused || prefersReducedMotion()) return;
    const timer = setInterval(() => go(1), SLIDE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [count, paused, go]);

  // Keep the index on a real slide after one is removed.
  useEffect(() => {
    if (index >= count && count > 0) setIndex(count - 1);
  }, [index, count]);

  const settle = useCallback(
    async (slide: Slide, open: boolean) => {
      if (busy) return;
      setBusy(true);
      try {
        await markNotificationRead(slide.note.id);
      } catch {
        // Not marked: it comes back next visit, which is safe.
      }
      if (!alive.current) return;
      setBusy(false);
      setSlides((all) => all.filter((s) => s.note.id !== slide.note.id));
      if (open) router.push(`/post/${slide.post.id}`);
    },
    [busy, router],
  );

  if (count === 0) return null;
  const current = slides[Math.min(index, count - 1)];
  const { note, post } = current;
  const logo = post.author.logoUrl;
  const preview = (post.body ?? post.excerpt ?? '').trim();
  const position = Math.min(index, count - 1) + 1;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Announcements from your institutions"
      data-testid="announcement-banner"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
      }}
      className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#3525cd] via-[#6d28d9] to-[#c2410c] text-white shadow-card"
    >
      {/* Soft shapes, as on an offer banner */}
      <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10" />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-20 right-24 h-40 w-40 rounded-full bg-white/10" />

      <div
        role="group"
        aria-roledescription="slide"
        aria-label={`${position} of ${count}`}
        className="relative px-5 pb-4 pt-4 sm:px-7 sm:pt-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="h-9 w-9 shrink-0 rounded-lg bg-white object-cover ring-2 ring-white/60" />
            ) : (
              <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/20 text-sm font-bold ring-2 ring-white/40">
                {post.author.displayName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <p className="min-w-0 truncate text-xs font-bold uppercase tracking-wide text-white/90">
              {post.author.displayName}
              <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 align-middle text-[10px] normal-case tracking-normal">
                <Megaphone className="h-3 w-3" strokeWidth={2.2} aria-hidden="true" />
                Announcement
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void settle(current, false)}
            aria-label="Close this announcement"
            disabled={busy}
            className="-mr-2 -mt-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/90 hover:bg-white/20 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/50 disabled:opacity-60"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <h2 className="mt-3 line-clamp-2 font-heading text-xl font-extrabold leading-tight sm:text-2xl">
          {post.title || note.body || note.title}
        </h2>
        {preview ? <p className="mt-1.5 line-clamp-1 text-sm text-white/85">{preview}</p> : null}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void settle(current, true)}
            disabled={busy}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-white px-4 text-sm font-bold text-[#3525cd] shadow-sm hover:bg-white/90 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/50 disabled:opacity-60"
          >
            View announcement
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <p className="text-xs font-medium text-white/80">{audienceLine(note.data?.audience)}</p>
        </div>

        {count > 1 ? (
          <div className="mt-3 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Previous announcement"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/15 hover:bg-white/30 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/50"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-1.5">
              {slides.map((s, i) => (
                <button
                  key={s.note.id}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Show announcement ${i + 1} of ${count}`}
                  aria-current={i === position - 1 ? 'true' : undefined}
                  className={`h-2 cursor-pointer rounded-full transition-all focus:outline-none focus-visible:ring-4 focus-visible:ring-white/50 ${
                    i === position - 1 ? 'w-5 bg-white' : 'w-2 bg-white/50 hover:bg-white/80'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Next announcement"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/15 hover:bg-white/30 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/50"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
