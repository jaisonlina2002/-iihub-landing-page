'use client';

/**
 * How many steps back inside the app this page can go, kept IN MEMORY only.
 *
 * Memory resets on every full page load, so a page opened from a link
 * (WhatsApp, email, a new tab, a bookmark) starts at 0 and the Back button
 * uses its fallback instead of leaving the site. Session or local storage
 * would survive into a new tab or a later visit in the same tab and send Back
 * off the site, which is why they are not used here.
 *
 * NavigationTracker counts forward moves (+1) and browser Back/Forward (-1;
 * Forward is counted as -1 too, which only ever makes Back more careful).
 */
let depth = 0;
let started = false;
let popPending = false;
let lastPath: string | null = null;

/** Called by NavigationTracker once per pathname the app shows. */
export function recordPathname(pathname: string): void {
  // The same path again (React runs effects twice in development) is not a step.
  if (pathname === lastPath) return;
  lastPath = pathname;
  if (!started) {
    started = true; // the page this load opened on: nothing behind it yet
    return;
  }
  if (popPending) {
    popPending = false;
    depth = Math.max(0, depth - 1);
    return;
  }
  depth += 1;
}

/** Called on the browser's popstate (Back/Forward buttons, history.back()). */
export function recordPopState(): void {
  popPending = true;
}

/**
 * True when Back can go to an earlier page of this site: a step taken inside
 * the app since this load, or a full page load that came from this site.
 */
export function hasInAppHistory(): boolean {
  if (typeof window === 'undefined') return false;
  if (depth > 0) return true;
  try {
    const ref = document.referrer;
    return (
      Boolean(ref) &&
      new URL(ref).origin === window.location.origin &&
      ref !== window.location.href &&
      window.history.length > 1
    );
  } catch {
    return false;
  }
}

/** For tests: back to a fresh page load. */
export function resetInAppHistory(): void {
  depth = 0;
  started = false;
  popPending = false;
  lastPath = null;
}

/** Where Back goes when there is nothing to go back to. */
export function resolveDefaultFallback(pathname: string): string {
  if (/^\/(forgot-password|reset-password|otp)(\/|$)/.test(pathname)) return '/login';
  if (pathname.startsWith('/org/')) return '/org/dashboard';
  return '/feed';
}
