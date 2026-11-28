/**
 * The browser origins allowed to call the API with credentials, from
 * CORS_ORIGINS (comma separated; staging sets https://<WEB_HOST>).
 *
 * Read on every call rather than once at import, because the Socket.IO
 * gateway's options are built when its decorator runs, before ConfigModule has
 * loaded a local .env.
 */
export function allowedOrigins(): string[] | null {
  const list = process.env.CORS_ORIGINS?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return list && list.length > 0 ? list : null;
}

/**
 * Whether a request from `origin` may use the API with credentials.
 *
 * - No CORS_ORIGINS configured (local development): every origin, as before.
 * - No Origin header: a non-browser client (curl, a server, a native app).
 *   Browsers always send Origin on cross-origin requests and on every
 *   WebSocket handshake, so this cannot be used to ride a signed-in person's
 *   cookies; such a client still needs its own session token.
 * - Otherwise: exact match only, so https://staging.i2hub.in.evil.example and
 *   "null" are refused.
 *
 * This is not authentication: every route and socket still checks the session.
 */
export function isOriginAllowed(origin: string | undefined | null): boolean {
  const list = allowedOrigins();
  if (!list) return true;
  if (!origin) return true;
  return list.includes(origin);
}

/** Fail fast in production if CORS_ORIGINS is missing so credentials are never open to all origins. */
export function assertProductionCorsOrigins(): void {
  if (process.env.NODE_ENV === 'production' && !allowedOrigins()) {
    throw new Error('CORS_ORIGINS must be configured in production.');
  }
}
