import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { HttpGoogleOAuthClient } from './google-oauth.client';
import { GoogleSessionStore } from './google-session.store';
import { readGoogleConfig } from './google.config';
import { codeChallengeFor, newCodeVerifier, newState } from './pkce.util';

describe('PKCE and state (M2-4-07)', () => {
  it('matches the RFC 7636 test vector for S256', () => {
    // RFC 7636 appendix B.
    expect(codeChallengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('makes verifiers in the 43-128 character range using only URL-safe characters', () => {
    const verifier = newCodeVerifier();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(verifier.length).toBeLessThanOrEqual(128);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('never repeats a state or a verifier', () => {
    const states = new Set(Array.from({ length: 50 }, () => newState()));
    const verifiers = new Set(Array.from({ length: 50 }, () => newCodeVerifier()));
    expect(states.size).toBe(50);
    expect(verifiers.size).toBe(50);
    expect([...states][0]).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('readGoogleConfig', () => {
  const full = {
    GOOGLE_CLIENT_ID: ' id ',
    GOOGLE_CLIENT_SECRET: 'secret',
    GOOGLE_REDIRECT_URI: 'https://api.example.test/api/auth/callback',
    WEB_APP_URL: 'https://web.example.test/',
  } as NodeJS.ProcessEnv;

  it('is configured only when id, secret and redirect URI are all set', () => {
    expect(readGoogleConfig(full)).toMatchObject({
      clientId: 'id',
      clientSecret: 'secret',
      redirectUri: 'https://api.example.test/api/auth/callback',
      configured: true,
    });
    expect(readGoogleConfig({ ...full, GOOGLE_CLIENT_SECRET: '' }).configured).toBe(false);
    expect(readGoogleConfig({ ...full, GOOGLE_REDIRECT_URI: undefined }).configured).toBe(false);
    expect(readGoogleConfig({}).configured).toBe(false);
  });

  it('takes the web app URL from WEB_APP_URL without a trailing slash', () => {
    expect(readGoogleConfig(full).webAppUrl).toBe('https://web.example.test');
  });

  it('falls back to the first CORS origin, then to localhost', () => {
    expect(
      readGoogleConfig({ CORS_ORIGINS: ' https://a.test , https://b.test' } as NodeJS.ProcessEnv)
        .webAppUrl,
    ).toBe('https://a.test');
    expect(readGoogleConfig({} as NodeJS.ProcessEnv).webAppUrl).toBe('http://localhost:3000');
  });
});

describe('HttpGoogleOAuthClient', () => {
  const client = new HttpGoogleOAuthClient();
  const saved = { ...process.env };
  const fetchMock = jest.fn<typeof fetch>();
  const realFetch = globalThis.fetch;

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = 'client-123';
    process.env.GOOGLE_CLIENT_SECRET = 'secret-456';
    process.env.GOOGLE_REDIRECT_URI = 'https://api.example.test/api/auth/callback';
    fetchMock.mockReset();
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    process.env = { ...saved };
  });

  it('builds an authorization URL with the exact redirect URI, state and an S256 challenge', () => {
    const url = new URL(client.authorizationUrl({ state: 'st', codeChallenge: 'ch' }));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'client-123',
      redirect_uri: 'https://api.example.test/api/auth/callback',
      response_type: 'code',
      scope: 'openid email profile',
      state: 'st',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
  });

  describe('exchangeCode', () => {
    it('posts the code with the PKCE verifier and the client secret', async () => {
      fetchMock.mockResolvedValueOnce(json({ access_token: 'at-1', token_type: 'Bearer' }));
      await expect(client.exchangeCode({ code: 'c', codeVerifier: 'v' })).resolves.toEqual({
        accessToken: 'at-1',
      });

      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe('https://oauth2.googleapis.com/token');
      expect(init?.method).toBe('POST');
      const body = new URLSearchParams(String(init?.body));
      expect(Object.fromEntries(body)).toEqual({
        code: 'c',
        client_id: 'client-123',
        client_secret: 'secret-456',
        redirect_uri: 'https://api.example.test/api/auth/callback',
        grant_type: 'authorization_code',
        code_verifier: 'v',
      });
    });

    it('fails on a non-2xx answer without leaking the body', async () => {
      fetchMock.mockResolvedValueOnce(json({ error: 'invalid_grant' }, 400));
      await expect(client.exchangeCode({ code: 'c', codeVerifier: 'v' })).rejects.toThrow(
        /status 400/,
      );
    });

    it('fails when Google answers without an access token', async () => {
      fetchMock.mockResolvedValueOnce(json({ token_type: 'Bearer' }));
      await expect(client.exchangeCode({ code: 'c', codeVerifier: 'v' })).rejects.toThrow(
        /no access token/,
      );
    });
  });

  describe('fetchProfile', () => {
    it('sends the bearer token and normalises the profile', async () => {
      fetchMock.mockResolvedValueOnce(
        json({
          sub: ' 1234 ',
          email: 'Asha.Rao@Example.COM',
          email_verified: true,
          name: 'Asha Rao',
          given_name: 'Asha',
          family_name: 'Rao',
          picture: 'https://lh3.example.test/a.jpg',
        }),
      );
      await expect(client.fetchProfile('at-1')).resolves.toEqual({
        sub: '1234',
        email: 'asha.rao@example.com',
        emailVerified: true,
        name: 'Asha Rao',
        givenName: 'Asha',
        familyName: 'Rao',
        picture: 'https://lh3.example.test/a.jpg',
      });
      const [, init] = fetchMock.mock.calls[0];
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer at-1');
    });

    it('reads email_verified when Google sends it as the string "true", and refuses anything else', async () => {
      fetchMock.mockResolvedValueOnce(json({ sub: '1', email: 'a@b.test', email_verified: 'true' }));
      expect((await client.fetchProfile('t')).emailVerified).toBe(true);
      fetchMock.mockResolvedValueOnce(json({ sub: '1', email: 'a@b.test', email_verified: 'false' }));
      expect((await client.fetchProfile('t')).emailVerified).toBe(false);
      fetchMock.mockResolvedValueOnce(json({ sub: '1', email: 'a@b.test' }));
      expect((await client.fetchProfile('t')).emailVerified).toBe(false);
    });

    it('falls back to the part of the email before the @ when there is no name', async () => {
      fetchMock.mockResolvedValueOnce(json({ sub: '1', email: 'asha@b.test', email_verified: true }));
      const profile = await client.fetchProfile('t');
      expect(profile.name).toBe('asha');
      expect(profile.picture).toBeUndefined();
    });

    it('fails on a non-2xx answer and on a profile without subject or email', async () => {
      fetchMock.mockResolvedValueOnce(json({}, 401));
      await expect(client.fetchProfile('t')).rejects.toThrow(/status 401/);
      fetchMock.mockResolvedValueOnce(json({ email: 'a@b.test' }));
      await expect(client.fetchProfile('t')).rejects.toThrow(/no subject or email/);
      fetchMock.mockResolvedValueOnce(json({ sub: '1' }));
      await expect(client.fetchProfile('t')).rejects.toThrow(/no subject or email/);
    });
  });
});

describe('GoogleSessionStore', () => {
  let map: Map<string, string>;
  let redis: {
    set: jest.MockedFunction<(k: string, v: string, ...rest: unknown[]) => Promise<string>>;
    getdel: jest.MockedFunction<(k: string) => Promise<string | null>>;
    get: jest.MockedFunction<(k: string) => Promise<string | null>>;
    del: jest.MockedFunction<(k: string) => Promise<number>>;
  };
  let store: GoogleSessionStore;

  beforeEach(() => {
    map = new Map<string, string>();
    redis = {
      set: jest.fn(async (k: string, v: string) => { map.set(k, v); return 'OK'; }),
      getdel: jest.fn(async (k: string) => { const v = map.get(k) ?? null; map.delete(k); return v; }),
      get: jest.fn(async (k: string) => map.get(k) ?? null),
      del: jest.fn(async (k: string) => (map.delete(k) ? 1 : 0)),
    };
    store = new GoogleSessionStore(redis as never);
  });

  it('saveState with rememberMe=true round-trips through consumeState', async () => {
    await store.saveState('s1', 'v1', true);
    await expect(store.consumeState('s1')).resolves.toEqual({ codeVerifier: 'v1', rememberMe: true });
  });

  it('saveState with default rememberMe (false) round-trips through consumeState', async () => {
    // Uses the default-parameter branch (rememberMe = false).
    await store.saveState('s2', 'v2');
    await expect(store.consumeState('s2')).resolves.toEqual({ codeVerifier: 'v2', rememberMe: false });
  });

  it('consumeState returns null when the key is missing (deleted after first use)', async () => {
    await store.saveState('once', 'v', true);
    await store.consumeState('once'); // consume
    await expect(store.consumeState('once')).resolves.toBeNull();
  });

  it('consumeState falls back to legacy plain-string verifier (JSON.parse throws)', async () => {
    // A plain string is not valid JSON — the catch block runs and returns rememberMe=false.
    map.set('oauth:google:state:legacy', 'plain-verifier');
    await expect(store.consumeState('legacy')).resolves.toEqual({ codeVerifier: 'plain-verifier', rememberMe: false });
  });

  it('consumeState uses legacy fallback when parsed JSON has no codeVerifier field', async () => {
    // Valid JSON but no codeVerifier — hits the else branch of the type-check.
    map.set('oauth:google:state:noverifier', JSON.stringify({ something: 'else' }));
    // Falls through to the return at the bottom: treats the raw string as the verifier.
    const result = await store.consumeState('noverifier');
    expect(result).toEqual({ codeVerifier: JSON.stringify({ something: 'else' }), rememberMe: false });
  });

  it('savePending with rememberMe=true stores the flag and getPending returns it', async () => {
    const ticket = await store.savePending({ sub: '1', email: 'a@b.test', emailVerified: true, name: 'A' }, true);
    await expect(store.getPending(ticket)).resolves.toMatchObject({ sub: '1', rememberMe: true });
  });

  it('savePending with default rememberMe (false) omits the flag', async () => {
    // Uses the default-parameter branch (rememberMe = false).
    const ticket = await store.savePending({ sub: '2', email: 'b@b.test', emailVerified: false, name: 'B' });
    const pending = await store.getPending(ticket);
    expect(pending).toMatchObject({ sub: '2' });
    expect(pending?.rememberMe).toBe(false);
  });

  it('getPending returns null when the key is missing', async () => {
    await expect(store.getPending('no-such-ticket')).resolves.toBeNull();
  });

  it('getPending returns null when the stored JSON is malformed', async () => {
    map.set('oauth:google:pending:bad', '{not-json');
    await expect(store.getPending('bad')).resolves.toBeNull();
  });

  it('deletePending removes the pending profile', async () => {
    const ticket = await store.savePending({ sub: '3', email: 'c@b.test', emailVerified: true, name: 'C' }, false);
    await store.deletePending(ticket);
    await expect(store.getPending(ticket)).resolves.toBeNull();
  });
});
