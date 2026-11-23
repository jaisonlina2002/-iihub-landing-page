export const RATE_LIMIT_REDIS_CLIENT = 'RATE_LIMIT_REDIS_CLIENT';

/**
 * Every limit is keyed by the thing the limit is actually about.
 *
 * One rule drives the split: an IP address is not a person. A university, an
 * office and a mobile carrier each put thousands of people behind one address
 * (NAT), so an IP-keyed limit that is tight enough to stop a script will also
 * lock out a whole campus at 09:00. IP buckets are therefore tripwires - high
 * enough that a building fits under them - while the real controls are keyed
 * by identity: the account being signed in to, the email being registered, the
 * user id behind an authenticated request.
 *
 * The user-id buckets are the ones that matter at 100k users; IP buckets exist
 * to catch one machine spraying at everything, not to shape normal traffic.
 */
export const RATE_LIMITS = {
  // Sign-in. The identifier bucket is the per-account control (5 guesses a
  // minute): one person, one account. The IP wall is deliberately loose - 800
  // students arriving at once is normal traffic, not an attack.
  LOGIN: {
    maxAttempts: 5,
    windowSeconds: 60,
  },
  LOGIN_IP: {
    maxAttempts: 600,
    windowSeconds: 60,
  },
  OTP: {
    maxAttempts: 3,
    windowSeconds: 60,
  },
  OTP_IP: {
    maxAttempts: 300,
    windowSeconds: 60,
  },
  // Registration is keyed by email (one address cannot spawn accounts) and by
  // a per-IP ceiling sized for a campus orientation session - the old 5/hour
  // per IP meant only five students per hour could sign up from an entire
  // college. Email verification is what actually limits account creation.
  REGISTRATION: {
    maxAttempts: 5,
    windowSeconds: 60 * 60,
  },
  REGISTRATION_IP: {
    maxAttempts: 600,
    windowSeconds: 60 * 60,
  },
  // GET /api/auth/org/domain-status - a probe fired while the person types,
  // so it is far more generous than the write paths but still bounded. Only
  // organisation/institution admins reach it, not students.
  DOMAIN_STATUS: {
    maxAttempts: 30,
    windowSeconds: 60,
  },
  // GET /api/auth/google, /callback and /google/confirm (M2-4-07). Keyed by IP
  // because no account exists yet; loose for the same campus reason as login.
  OAUTH: {
    maxAttempts: 600,
    windowSeconds: 60,
  },
  // Search and the typeahead share one per-person bucket (120/min: typing fires a call per pause).
  SEARCH: {
    maxAttempts: 120,
    windowSeconds: 60,
  },
  // Full search results: tighter than typeahead. Per person when signed in, per IP when signed out.
  SEARCH_RESULTS: {
    maxAttempts: 60,
    windowSeconds: 60,
  },
  SEARCH_RESULTS_IP: {
    maxAttempts: 120,
    windowSeconds: 60,
  },
  // Typeahead: looser than full search. Per person when signed in, per IP when signed out.
  SEARCH_SUGGEST: {
    maxAttempts: 120,
    windowSeconds: 60,
  },
  SEARCH_SUGGEST_IP: {
    maxAttempts: 240,
    windowSeconds: 60,
  },
  // GET /api/notifications (Sprint 6 baseline: list 30/min). Per user; the
  // bell badge uses the separate, cached unread-count route.
  NOTIFICATION_LIST: {
    maxAttempts: 30,
    windowSeconds: 60,
  },
  // POST /api/posts/:postId/attachments. Per person. Each upload can be 50 MB
  // and lands on disk before the scan, so the general 300/min user bucket is
  // far too loose: one script could write 15 GB a minute. 20 a minute covers a
  // person attaching a folder of files; 200 a day bounds the disk one account
  // can fill. Checked in a guard, before the file is received.
  UPLOAD: {
    maxAttempts: 20,
    windowSeconds: 60,
  },
  UPLOAD_DAY: {
    maxAttempts: 200,
    windowSeconds: 24 * 60 * 60,
  },
  // POST /api/notifications/unsubscribe (E.1): unauthenticated, signed token.
  // Per-IP tripwire against token-guessing spray; the action is idempotent.
  UNSUBSCRIBE: {
    maxAttempts: 10,
    windowSeconds: 60,
  },
  // POST /api/relationships/request/:userId. A burst guard against scripts only
  // (TC_NOTIF_010: 10 a second per person); nobody clicking reaches it. The limit
  // people can meet is the weekly invitation limit below, as LinkedIn does. A
  // campus is one IP and AGENTS.md says authenticated routes are limited per user,
  // so the IP bucket is only a flood tripwire (like LOGIN_IP).
  CONNECTION_REQUEST: {
    maxAttempts: 10,
    windowSeconds: 1,
  },
  CONNECTION_REQUEST_IP: {
    maxAttempts: 600,
    windowSeconds: 60,
  },
  FAILED_LOGIN: {
    maxAttempts: 5,
    windowSeconds: 15 * 60,
  },
  // Authenticated traffic (feed, posts, profile, wallet, pages). Keyed by user
  // id, so a shared campus IP is irrelevant: 300 requests a minute is far above
  // what a person browsing does, and far below what a script needs.
  USER: {
    maxAttempts: 300,
    windowSeconds: 60,
  },
  // A coarse per-IP tripwire on authenticated traffic, alongside the user
  // bucket. It is NOT the control - at 6,000/min it cannot be, because a
  // campus genuinely produces thousands of requests a minute. It only catches
  // a single source generating absurd volume, which the edge should handle
  // first. Switched on outside tests.
  IP_CEILING: {
    maxAttempts: 6000,
    windowSeconds: 60,
  },
  // Asking a post's owner for a file (Update 2): each request notifies the
  // owner, so it is the spam vector. Keyed by the person.
  DOCUMENT_ACCESS_REQUEST: {
    maxAttempts: 10,
    windowSeconds: 60 * 60,
  },
  // Watermarked downloads: each one loads and rewrites a PDF of up to 50 MB in
  // this process, so a person gets a handful, not the USER budget.
  DOCUMENT_DOWNLOAD: {
    maxAttempts: 20,
    windowSeconds: 10 * 60,
  },
  // The floor for unauthenticated traffic on routes with no bucket of their
  // own (health, refresh, public pages). Also a tripwire, not a control.
  // Switched off in test runs (NODE_ENV === 'test') so jest suites that
  // hammer one IP keep working; on everywhere else, including staging.
  GLOBAL: {
    maxAttempts: 300,
    windowSeconds: 60,
  },
} as const;

/**
 * Connection invitations a person may send in any rolling 7 days, as LinkedIn
 * limits them (about 100 a week): only invitations that were actually sent count,
 * a withdrawn one included.
 */
export const WEEKLY_INVITATION_LIMIT = 100;
export const INVITATION_WINDOW_SECONDS = 7 * 24 * 60 * 60;
