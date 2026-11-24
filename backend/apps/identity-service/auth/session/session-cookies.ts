import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  serializeCookie,
} from './cookie.util';
import { SESSION_ABSOLUTE_LIFETIME_SECONDS } from './session.constants';

/**
 * The two Set-Cookie values that make the browser signed in: the short-lived
 * access token, and the refresh token scoped to /api/auth. The same pair every
 * sign-in path sets (password, email code, organisation, Google).
 */
export function sessionCookies(tokens: {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}): string[] {
  // M2-6-16B: neither cookie may outlive the session it belongs to. The
  // access token is capped at the absolute lifetime too, so a token handed out
  // on day 29 does not still work on day 31.
  const absolute = SESSION_ABSOLUTE_LIFETIME_SECONDS;
  return [
    serializeCookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
      maxAgeSeconds: Math.min(tokens.expiresIn, absolute),
    }),
    serializeCookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
      maxAgeSeconds: absolute,
      path: '/api/auth',
    }),
  ];
}
