import { Injectable } from '@nestjs/common';

import { readGoogleConfig } from './google.config';

/** What Google tells us about the person, already normalised. */
export interface GoogleProfile {
  /** Google's stable account id. Never changes, unlike the email address. */
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  givenName?: string;
  familyName?: string;
  picture?: string;
}

/**
 * The three calls the server makes to Google. An interface (with a DI token)
 * so the sign-in flow can be tested against a fake without any network.
 */
export interface GoogleOAuthClient {
  authorizationUrl(input: { state: string; codeChallenge: string }): string;
  exchangeCode(input: { code: string; codeVerifier: string }): Promise<{ accessToken: string }>;
  fetchProfile(accessToken: string): Promise<GoogleProfile>;
}

const AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Authorization-code flow with PKCE against Google. The access token comes
 * straight from Google's token endpoint over TLS and is used once to read the
 * profile, so there is no ID token to verify. Only the openid, email and
 * profile scopes are requested.
 */
@Injectable()
export class HttpGoogleOAuthClient implements GoogleOAuthClient {
  authorizationUrl({ state, codeChallenge }: { state: string; codeChallenge: string }): string {
    const { clientId, redirectUri } = readGoogleConfig();
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      // Always show the account chooser so a shared computer does not silently
      // sign in as whoever was last signed in to Google.
      prompt: 'select_account',
    });
    return `${AUTHORIZATION_ENDPOINT}?${params.toString()}`;
  }

  async exchangeCode({
    code,
    codeVerifier,
  }: {
    code: string;
    codeVerifier: string;
  }): Promise<{ accessToken: string }> {
    const { clientId, clientSecret, redirectUri } = readGoogleConfig();
    const response = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier,
      }).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Google token exchange failed with status ${response.status}`);
    }
    const body = (await response.json()) as { access_token?: unknown };
    if (typeof body.access_token !== 'string' || !body.access_token) {
      throw new Error('Google token response had no access token');
    }
    return { accessToken: body.access_token };
  }

  async fetchProfile(accessToken: string): Promise<GoogleProfile> {
    const response = await fetch(USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Google userinfo failed with status ${response.status}`);
    }
    const body = (await response.json()) as Record<string, unknown>;
    const text = (value: unknown): string | undefined =>
      typeof value === 'string' && value.trim() ? value.trim() : undefined;

    const sub = text(body.sub);
    const email = text(body.email);
    if (!sub || !email) {
      throw new Error('Google profile had no subject or email');
    }
    return {
      sub,
      email: email.toLowerCase(),
      // Google normally sends a boolean; some responses carry the string "true".
      emailVerified: body.email_verified === true || body.email_verified === 'true',
      name: text(body.name) ?? email.split('@')[0],
      givenName: text(body.given_name),
      familyName: text(body.family_name),
      picture: text(body.picture),
    };
  }
}
