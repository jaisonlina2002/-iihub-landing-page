/**
 * Minimal cookie helpers so the browser session flow works without pulling in
 * cookie-parser: parse the request Cookie header, serialize Set-Cookie values.
 */

/** Browser-flow cookie names. Postman / Bearer clients are unaffected. */
export const ACCESS_TOKEN_COOKIE = 'i2hub_at';
export const REFRESH_TOKEN_COOKIE = 'i2hub_rt';
/** Proves this browser passed the emailed code before ("remember this device"). */
export const TRUSTED_DEVICE_COOKIE = 'i2hub_td';
/**
 * Names the device a person signed in from (M2-6-12A), so "where am I signed
 * in" can tell their browsers apart. It carries a random secret; only its
 * SHA-256 is stored, so the cookie cannot be replayed even if the device
 * table leaks.
 */
export const DEVICE_COOKIE = 'i2hub_did';

/** Parses a Cookie request header into a name -> value map. */
export function parseCookies(header?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;

  for (const pair of header.split(';')) {
    const separator = pair.indexOf('=');
    if (separator < 1) continue;

    const name = pair.slice(0, separator).trim();
    if (!name) continue;

    const value = pair.slice(separator + 1).trim();
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }

  return cookies;
}

export interface CookieOptions {
  /** Seconds until the cookie expires; omit for a session cookie. */
  maxAgeSeconds?: number;
  /** Defaults to `/`. */
  path?: string;
}

/**
 * Serializes one Set-Cookie value.
 *
 * HttpOnly keeps tokens out of JS reach (XSS), SameSite=Lax blocks the cookie
 * on cross-site form posts (CSRF) while still allowing the same-site dev setup
 * (localhost:3000 -> localhost:4000 - ports are ignored by SameSite). Secure is
 * added only in production, where the site is HTTPS.
 */
export function serializeCookie(
  name: string,
  value: string,
  options: CookieOptions = {},
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${options.path ?? '/'}`];

  if (options.maxAgeSeconds !== undefined) {
    parts.push(`Max-Age=${Math.floor(options.maxAgeSeconds)}`);
  }

  parts.push('HttpOnly', 'SameSite=Lax');
  if (process.env.NODE_ENV === 'production') parts.push('Secure');

  return parts.join('; ');
}

/** A Set-Cookie value that expires the cookie immediately. */
export function clearCookie(name: string, path = '/'): string {
  return serializeCookie(name, '', { maxAgeSeconds: 0, path });
}
