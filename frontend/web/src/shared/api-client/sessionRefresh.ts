/**
 * One place that decides when the browser may ask for a fresh sign-in.
 *
 * The server rotates the refresh token on every refresh and treats a token it
 * has already seen as a theft: it deletes the whole session. So two refreshes
 * that overlap (two tabs, or the quiet keep-alive and a 401 retry in the same
 * tab) sign the person out for no reason they can see.
 *
 * Every refresh goes through here. Inside one tab, callers share a single
 * request. Across tabs, a Web Lock lets only one tab refresh at a time; a tab
 * that waited its turn and finds another tab refreshed a moment ago just uses
 * the cookies that tab set, instead of asking again.
 */

const LOCK_NAME = 'i2hub-session-refresh';
const STAMP_KEY = 'i2hub:last-refresh';
/** A refresh this recent already gave every tab fresh cookies. */
export const RECENT_REFRESH_MS = 10_000;

let inFlight: Promise<boolean> | null = null;

const readStamp = (): number => {
  try {
    return Number(window.localStorage.getItem(STAMP_KEY)) || 0;
  } catch {
    return 0;
  }
};

const writeStamp = () => {
  try {
    window.localStorage.setItem(STAMP_KEY, String(Date.now()));
  } catch {
    // Storage blocked: the lock alone still prevents overlap.
  }
};

/** Runs `perform` (the actual refresh request; true when it succeeded) at most once at a time. */
export function refreshSessionOnce(perform: () => Promise<boolean>): Promise<boolean> {
  inFlight ??= (async () => {
    const run = async (): Promise<boolean> => {
      // Another tab (or this one) refreshed a moment ago: those cookies are current.
      if (Date.now() - readStamp() < RECENT_REFRESH_MS) return true;
      const ok = await perform();
      if (ok) writeStamp();
      return ok;
    };
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    return locks ? locks.request(LOCK_NAME, run) : run();
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}
