export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  /** Must be registered, character for character, in the Google Cloud client. */
  redirectUri: string;
  /** Where the browser is sent after the server is done (the Next.js site). */
  webAppUrl: string;
  /** False when the OAuth client has not been set up: the routes fail politely. */
  configured: boolean;
}

/**
 * Read at call time (not at import) so a test or a restart with new values
 * takes effect without rebuilding anything.
 *
 *   GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET   from the Google Cloud client
 *   GOOGLE_REDIRECT_URI                       https://<api host>/api/auth/callback
 *   WEB_APP_URL                               https://<web host>; defaults to the
 *                                             first CORS_ORIGINS entry, then localhost
 */
export function readGoogleConfig(env: NodeJS.ProcessEnv = process.env): GoogleConfig {
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? '';
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
  const redirectUri = env.GOOGLE_REDIRECT_URI?.trim() ?? '';
  const firstOrigin = env.CORS_ORIGINS?.split(',')
    .map((origin) => origin.trim())
    .find(Boolean);
  const webAppUrl = (env.WEB_APP_URL?.trim() || firstOrigin || 'http://localhost:3000').replace(
    /\/+$/,
    '',
  );

  return {
    clientId,
    clientSecret,
    redirectUri,
    webAppUrl,
    configured: Boolean(clientId && clientSecret && redirectUri),
  };
}
