/**
 * M2-4-07: Google sign-in. Names and limits shared by the pieces of the flow.
 */

/** DI token for the thing that talks to Google, so tests can replace it. */
export const GOOGLE_OAUTH_CLIENT = 'GOOGLE_OAUTH_CLIENT';

/**
 * Cookie that ties the browser that STARTED a Google sign-in to the one that
 * finishes it (login CSRF protection). It holds the same random `state` that
 * went to Google; the callback refuses a mismatch.
 */
export const GOOGLE_STATE_COOKIE = 'iihub_g_state';

/**
 * Cookie holding the ticket of a first-time Google user who has not yet
 * confirmed their details. The profile itself stays in Redis, never in the
 * cookie or the URL, so the browser cannot change who authenticated.
 */
export const GOOGLE_PENDING_COOKIE = 'iihub_g_pending';

/** Both cookies are only needed by the auth routes. */
export const GOOGLE_COOKIE_PATH = '/api/auth';

export const GOOGLE_STATE_TTL_SECONDS = 10 * 60;
export const GOOGLE_PENDING_TTL_SECONDS = 15 * 60;

export const GOOGLE_REDIS_PREFIX = {
  state: 'oauth:google:state:',
  pending: 'oauth:google:pending:',
} as const;

/** Why a Google sign-in was refused. Written to the audit trail and the login URL. */
export type GoogleFailureReason =
  | 'cancelled'
  | 'not_configured'
  | 'state_invalid'
  | 'exchange_failed'
  | 'google_error'
  | 'unverified_email'
  | 'individuals_only'
  | 'account_conflict'
  | 'account_inactive';

export const GOOGLE_MESSAGES = {
  PENDING_MISSING: 'Your Google sign-in has expired. Please start again.',
  DUPLICATE_GOOGLE: 'An account for this Google account already exists',
} as const;
