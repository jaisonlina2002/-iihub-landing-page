/**
 * Session policy. These numbers are the contract every protected route and
 * every test depends on - change them only together with the spec.
 */

/** A session with no authenticated request for this long is dead.
 *
 * Origin: TC_AUTH_008 (30 minutes). Product decision 30 Oct 2026 lengthened
 * it to 7 days because users were being logged out mid-work; on 31 Oct 2026
 * it was set to 1 hour. The separate absolute cap below stays the hard limit.
 * TC_AUTH_008 still runs, but against the current window (see its spec).
 */
export const SESSION_IDLE_TIMEOUT_SECONDS = 60 * 60;

/**
 * The floor between two counted user actions (M2-6-16A). A burst of clicks
 * must not write to Redis on every keystroke, so lastActiveAt moves at most
 * once a minute. The idle window is an hour, so a minute of lag is noise.
 */
export const SESSION_ACTIVITY_MIN_INTERVAL_MS = 60 * 1000;

/**
 * Hard cap from login, however active the session stays (30 days).
 *
 * Product decision 2026-11-10 (change request section 2): a session lives at
 * most 30 days. It was 7 days before. Nothing may outlive this - the access
 * token and the refresh cookie are both capped at it.
 */
export const SESSION_ABSOLUTE_LIFETIME_SECONDS = 30 * 24 * 60 * 60;

/**
 * When "Remember me" is checked at sign-in (password/OTP or Google), that
 * session's idle window matches the 30-day absolute lifetime instead of 1 hour.
 */
export const SESSION_REMEMBER_IDLE_TIMEOUT_SECONDS = SESSION_ABSOLUTE_LIFETIME_SECONDS;

/**
 * "Remember this device": how long a device that passed the emailed code once
 * may skip it at sign-in (Product decision 31 Oct 2026: 30 days). The password
 * is always asked; only the code is skipped.
 */
export const TRUSTED_DEVICE_LIFETIME_SECONDS = 30 * 24 * 60 * 60;

/** A 4th login evicts the oldest of these. */
export const MAX_SESSIONS_PER_USER = 3;

/**
 * The only body a rejected request ever gets. The same text for a missing,
 * malformed, forged, expired, idle, evicted or logged-out token, so a caller
 * cannot learn which one it was.
 */
export const SESSION_EXPIRED_MESSAGE = 'Session Expired - Please Login Again';

/** One Redis hash per user; each field is a session id. */
export const sessionKey = (userId: string): string => `session:${userId}`;

/**
 * Redis pub/sub channel announcing that sessions ended on purpose: a device
 * terminated from Settings, "sign out of all devices", a password reset, or the
 * oldest session evicted by a new sign-in. Every API instance listens and tells
 * the browser of that session to sign out at once, instead of waiting for its
 * next request to fail (the socket gateway does this).
 *
 * Message: JSON `{ userId, sessionIds }`; `sessionIds: null` means every session
 * of that user.
 */
export const SESSION_ENDED_CHANNEL = 'session-ended';

export interface SessionEndedMessage {
  userId: string;
  sessionIds: string[] | null;
}
