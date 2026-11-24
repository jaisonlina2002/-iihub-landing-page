'use client';

import { Megaphone, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { relationshipLabel } from '@/features/organization/api/associations';
import { fetchPostDetail, type PostDetail } from '@/features/feed/api/engagement';
import { attachmentUrl } from '@/features/feed/api/feed';
import { fetchUnreadAnnouncements, markNotificationRead, type NotificationItem } from '@/features/notification/api/notifications';

/** At most this many banners per visit; the rest wait in the notifications. */
export const BANNER_LIMIT = 3;
/** A short pause after the page opens, so the banner never lands mid-click. */
export const BANNER_DELAY_MS = 1200;
/** Screens where a banner would interrupt: writing a post, finishing sign-up, signing in. */
const QUIET_PREFIXES = ['/create', '/profile-setup', '/login', '/signup', '/register', '/verify', '/onboarding'];

/** Ids already offered this browser visit (a per-tab convenience; "seen" itself is the server's read flag). */
const SHOWN_KEY = 'iihub.announcementBanner.shown';
let checkedThisLoad = false;

/** Test hook: forget this page load's check. */
export function resetAnnouncementBanner(): void {
  checkedThisLoad = false;
}

function shownIds(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(SHOWN_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

function rememberShown(id: string): void {
  try {
    const ids = shownIds();
    ids.add(id);
    sessionStorage.setItem(SHOWN_KEY, JSON.stringify([...ids].slice(-50)));
  } catch {
    // Storage blocked: the banner may show again next page, never worse.
  }
}

/** "For: Current student, Alumni", or every confirmed association. */
export function audienceLine(audience: readonly string[] | undefined): string {
  if (!audience || audience.length === 0) return 'For everyone confirmed with this institution';
  return `For: ${audience.map(relationshipLabel).join(', ')}`;
}

const isPicture = (contentType: string) => /^image\/(png|jpe?g|webp)$/i.test(contentType);

function pictureOf(post: PostDetail): string | null {
  const image = post.attachments.find((a) => a.clean && a.access !== 'on_request' && isPicture(a.contentType));
  return image ? attachmentUrl(post.id, image.id) : null;
}

const dateOf = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

type Current = { note: NotificationItem; post: PostDetail };

/**
 * The institution announcement banner (Institution Workspace step 4). A person
 * whose institution chose "Notify my students" has an unread
 * college_announcement notification; this shows those, newest first, one at a
 * time, as a non-blocking card. Dismissing or opening marks that notification
 * read on the server, so it is gone on every device; anything not acted on
 * stays in the notification centre. Checked once per page load, never on the
 * quiet screens.
 */
export default function AnnouncementBanner() {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const [queue, setQueue] = useState<NotificationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState<Current | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const quiet = QUIET_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // One look per page load, after a short pause.
  useEffect(() => {
    if (quiet || checkedThisLoad) return;
    const timer = setTimeout(() => {
      checkedThisLoad = true;
      // Started inside a promise so even a synchronous failure lands in catch.
      Promise.resolve()
        .then(() => fetchUnreadAnnouncements(BANNER_LIMIT))
        .then((items) => {
          if (!alive.current) return;
          const seen = shownIds();
          const fresh = items.filter((n) => n.entityType === 'post' && n.entityId && !seen.has(n.id)).slice(0, BANNER_LIMIT);
          setTotal(fresh.length);
          setQueue(fresh);
        })
        .catch(() => {
          // No banner is better than an error box: the bell still has them.
        });
    }, BANNER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [quiet]);

  // Load the post behind the next notification in the queue.
  useEffect(() => {
    if (current || queue.length === 0) return;
    const [note, ...rest] = queue;
    let cancelled = false;
    fetchPostDetail(note.entityId!).then((state) => {
      if (cancelled || !alive.current) return;
      if (state.status === 'ready') {
        rememberShown(note.id);
        setCurrent({ note, post: state.post });
      } else {
        // Deleted since: it has nothing to show, so it is settled quietly.
        if (state.status === 'missing') void markNotificationRead(note.id).catch(() => undefined);
        setTotal((t) => Math.max(0, t - 1));
      }
      setQueue(rest);
    });
    return () => {
      cancelled = true;
    };
  }, [queue, current]);

  const settle = useCallback(
    async (open: boolean) => {
      if (!current || busy) return;
      setBusy(true);
      const { note, post } = current;
      try {
        await markNotificationRead(note.id);
      } catch {
        // Not marked: it may come back next visit, which is safe.
      }
      if (!alive.current) return;
      setBusy(false);
      setCurrent(null);
      if (open) router.push(`/post/${post.id}`);
    },
    [busy, current, router],
  );

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void settle(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, settle]);

  if (!current || quiet) return null;
  const { note, post } = current;
  const picture = pictureOf(post);
  const logo = post.author.logoUrl;
  const position = total - queue.length;
  const preview = (post.body ?? post.excerpt ?? '').trim();

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-labelledby="announcement-banner-title"
      data-testid="announcement-banner"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md overflow-hidden rounded-2xl border border-violet-200 bg-white shadow-[0_12px_40px_rgba(30,27,75,0.18)] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:mx-0 sm:w-[26rem]"
    >
      <div className="flex items-center justify-between gap-2 bg-violet-50 px-4 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-violet-800">
          <Megaphone className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Announcement
          {total > 1 ? <span className="font-semibold normal-case text-violet-600">· {position} of {total}</span> : null}
        </span>
        <button
          type="button"
          onClick={() => void settle(false)}
          aria-label="Dismiss announcement"
          disabled={busy}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-violet-700 hover:bg-violet-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:opacity-60"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-3 px-4 py-3">
        <div className="flex items-center gap-2.5">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
          ) : (
            <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-sm font-bold text-violet-800">
              {post.author.displayName.slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">{post.author.displayName}</p>
            <p className="truncate text-xs text-slate-500">
              {dateOf(post.publishedAt)}
              {dateOf(post.publishedAt) ? ' · ' : ''}
              {audienceLine(note.data?.audience)}
            </p>
          </div>
        </div>

        <h2 id="announcement-banner-title" className="font-heading text-base font-bold leading-snug text-slate-900">
          {post.title || note.body || note.title}
        </h2>
        {preview ? <p className="line-clamp-3 text-sm leading-relaxed text-slate-600">{preview}</p> : null}
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt="" className="max-h-40 w-full rounded-xl object-cover" />
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => void settle(false)}
            disabled={busy}
            className="min-h-[36px] cursor-pointer rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:opacity-60"
          >
            {queue.length > 0 ? 'Next' : 'Dismiss'}
          </button>
          <button
            type="button"
            onClick={() => void settle(true)}
            disabled={busy}
            className="min-h-[36px] cursor-pointer rounded-xl bg-slate-900 px-4 text-sm font-bold text-white hover:bg-slate-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:opacity-60"
          >
            View announcement
          </button>
        </div>
      </div>
    </section>
  );
}
