import type { Request } from 'express';

/** Stored in the session:<userId> hash under the session id. Times in epoch ms. */
export interface SessionRecord {
  /** sha256 of the current refresh secret - the token itself is never stored. */
  refreshHash: string;
  createdAt: number;
  lastSeenAt: number;
  /**
   * The last REAL user action (M2-6-16A). The idle window is measured
   * against this, not against lastSeenAt: a tab that only polls must not keep
   * a session alive. Absent on a session created before this field existed -
   * such a session is treated as if it had just been active.
   */
  lastActiveAt?: number;
  /** createdAt + absolute lifetime; refresh never extends it. */
  expiresAt: number;
  /** Per-session idle window override (e.g. 30 days when "Remember me" is checked). */
  idleTimeoutMs?: number;
  /**
   * The device this session belongs to (M2-6-12A), so "where am I signed in"
   * can name the device. Absent for a session created before the device
   * registry existed.
   */
  deviceHash?: string;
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
  /**
   * The Set-Cookie for the device cookie (M2-6-12A). Set by the sign-in path
   * so the browser can be recognised next time.
   */
  deviceCookie?: string;
}

/** A live session, for the "where am I signed in" list (M2-6-12A). */
export interface LiveSession {
  id: string;
  createdAt: Date;
  lastSeenAt: Date;
  /**
   * The last REAL user action (M2-6-16A). The idle timeout is measured
   * against this, so it - not lastSeenAt - says how long the person has been
   * away.
   */
  lastActiveAt: Date;
  /** The device this session belongs to, when it was recorded. */
  deviceHash?: string;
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

/**
 * A device a person has signed in from (M2-6-12A).
 *
 * The label is browser + OS family with no version ("Chrome on Windows"), and
 * the network is already masked (IPv4 to a /24, IPv6 to a /48). The full
 * address stays in audit_log for security work and is never stored here.
 */
export interface DeviceRecord {
  id: string;
  label: string;
  maskedIp: string | null;
  lastSeenAt: Date;
}

/** A device known to the person, and whether the cookie that named it was theirs. */
export interface ResolvedDevice {
  device: DeviceRecord;
  /** The cookie did not name a device this person already has. */
  isNew: boolean;
  /**
   * This was the person's FIRST device: they had none before this sign-in.
   * It is not an intrusion, so it raises no security alert (TC_LOGIN_004).
   */
  isFirstDevice: boolean;
  /** The value to set in the cookie: a new secret, or the one that was sent. */
  cookieValue: string;
  /** The hash stored for the device. */
  deviceHash: string;
}
