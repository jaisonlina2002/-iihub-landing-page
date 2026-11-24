import { createHash, randomBytes } from 'node:crypto';

/**
 * PKCE (RFC 7636) and the OAuth `state` value. The verifier never leaves the
 * server except as the S256 challenge sent to Google, so an intercepted
 * authorization code is useless without it.
 */

/** Unguessable value that ties a callback to the sign-in that started it. */
export const newState = (): string => randomBytes(32).toString('base64url');

/** 64 URL-safe characters: inside the 43-128 range RFC 7636 allows. */
export const newCodeVerifier = (): string => randomBytes(48).toString('base64url');

/** code_challenge for code_challenge_method=S256. */
export const codeChallengeFor = (verifier: string): string =>
  createHash('sha256').update(verifier).digest('base64url');
