/**
 * Session policy. These numbers are the contract every protected route and
 * every test depends on - change them only together with the spec.
 */

/** A session with no authenticated request for this long is dead.
 *
 * Origin: TC_AUTH_008 (30 minutes). Product decision 30 Oct 2026: users were
 * being logged out mid-work, so this was lengthened to 7 days — effectively
 * "a working week", with the separate absolute cap remaining the real limit.
 * TC_AUTH_008 still runs, but against the current window (see its spec).
 */
export const SESSION_IDLE_TIMEOUT_SECONDS = 7 * 24 * 60 * 60;

/** Hard cap from login, however active the session stays (7 days). */
export const SESSION_ABSOLUTE_LIFETIME_SECONDS = 7 * 24 * 60 * 60;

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
