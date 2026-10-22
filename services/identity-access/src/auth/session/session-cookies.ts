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
  return [
    serializeCookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
      maxAgeSeconds: tokens.expiresIn,
    }),
    serializeCookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
      maxAgeSeconds: SESSION_ABSOLUTE_LIFETIME_SECONDS,
      path: '/api/auth',
    }),
  ];
}
