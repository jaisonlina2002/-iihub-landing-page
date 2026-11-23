/**
 * M2-4-02 permission layer constants. The two message strings are the entire
 * body a rejected caller ever gets: one fixed text per status code so no
 * answer reveals which check failed or whether the target even exists.
 */

/** 401 - no usable credential for this route. */
export const AUTH_REQUIRED_MESSAGE = 'Authentication required';

/** 403 - signed in, but not allowed. Same text for every forbidden case. */
export const FORBIDDEN_MESSAGE =
  'You do not have permission to perform this action';

/**
 * JWT `aud` for tokens issued to rows in platform_admins. User session tokens
 * carry no audience, so a user token can never satisfy a platform route and
 * vice versa - the claim is checked explicitly, not by key id or cookie name.
 */
export const PLATFORM_ADMIN_AUDIENCE = 'platform_admin';

/** Browser cookie holding the platform-admin access token (cf. i2hub_at). */
export const PLATFORM_ADMIN_ACCESS_COOKIE = 'i2hub_pa';
