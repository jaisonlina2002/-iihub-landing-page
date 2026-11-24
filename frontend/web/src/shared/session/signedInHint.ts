'use client';

/**
 * A yes/no marker in this browser: "someone signed in here recently".
 *
 * It is NOT a credential: the session itself is an httpOnly cookie on the API
 * host, which this site cannot read. The marker only decides whether the
 * landing and sign-in pages should ask the API "is someone signed in?".
 * Without it, anonymous visitors (most of the landing page's traffic) never
 * call the API, so they cost nothing and do not use up the per-IP limits a
 * whole college network shares.
 *
 * Set whenever the signed-in profile loads (useMe); cleared on sign-out and
 * whenever the API says the session is gone. A stale marker costs one check,
 * which then clears it.
 */
const KEY = 'i2hub_signed_in';

export function hasSignedInHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setSignedInHint(signedIn: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (signedIn) window.localStorage.setItem(KEY, '1');
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage blocked (private mode): the pages simply skip the check.
  }
}
