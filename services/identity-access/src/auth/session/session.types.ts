import type { Request } from 'express';

/** Stored in the session:<userId> hash under the session id. Times in epoch ms. */
export interface SessionRecord {
  /** sha256 of the current refresh secret - the token itself is never stored. */
  refreshHash: string;
  createdAt: number;
  lastSeenAt: number;
  /** createdAt + absolute lifetime; refresh never extends it. */
  expiresAt: number;
}

export interface AccessTokenPayload {
  sub: string;
  sid: string;
}

export interface SessionPrincipal {
  userId: string;
  sessionId: string;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  /** Access token lifetime in seconds. */
  expiresIn: number;
}

export interface CreatedSession extends IssuedTokens {
  sessionId: string;
  /** Sessions removed to stay within the per-user limit. */
  evictedSessionIds: string[];
}

/**
 * What refresh hands back: the new tokens plus the session they belong to, so
 * the caller can audit the rotation (Master doc 9.4 authentication events).
 * The controller strips these two before responding - they are not part of
 * the public API response.
 */
export interface RefreshedTokens extends IssuedTokens, SessionPrincipal {}

export interface AuthenticatedRequest extends Request {
  auth: SessionPrincipal;
}
