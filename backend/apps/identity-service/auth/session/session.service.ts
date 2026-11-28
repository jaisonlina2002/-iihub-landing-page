import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';
import Redis from 'ioredis';

import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import {
  MAX_SESSIONS_PER_USER,
  SESSION_ABSOLUTE_LIFETIME_SECONDS,
  SESSION_ACTIVITY_MIN_INTERVAL_MS,
  SESSION_ENDED_CHANNEL,
  SESSION_IDLE_TIMEOUT_SECONDS,
  SESSION_REMEMBER_IDLE_TIMEOUT_SECONDS,
  sessionKey,
  type SessionEndedMessage,
} from './session.constants';
import { SessionExpiredException } from './session-expired.exception';
import {
  CREATE_SESSION_SCRIPT,
  REAP_SESSION_SCRIPT,
  ROTATE_REFRESH_SCRIPT,
  TOUCH_ACTIVITY_SCRIPT,
  TOUCH_SESSION_SCRIPT,
} from './session.scripts';
import type {
  AccessTokenPayload,
  CreatedSession,
  IssuedTokens,
  LiveSession,
  RefreshedTokens,
  SessionPrincipal,
  SessionRecord,
} from './session.types';

const IDLE_TIMEOUT_MS = SESSION_IDLE_TIMEOUT_SECONDS * 1000;

// <userId>.<sessionId>.<secret>: both ids are UUIDs, the secret is 32 random
// bytes in base64url. The ids are not secret - they are in the JWT as well.
const REFRESH_TOKEN_PATTERN =
  /^([0-9a-f-]{36})\.([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/i;

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex');

/**
 * Server-side sessions backing our own short-lived JWTs.
 *
 * The JWT alone is not enough to authenticate: every request must also find
 * its session alive in Redis. That is what lets idle timeout, eviction and
 * logout take effect immediately instead of when the token happens to expire.
 */
type SessionEndReason = 'revoked' | 'signed_out' | 'evicted' | 'idle_timeout' | 'expired';

@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    private readonly jwt: JwtService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  /** Best-effort history row (M2-6-16C): never fails the auth operation. */
  private async recordSessionEnd(
    userId: string,
    sessionId: string,
    endReason: SessionEndReason,
    record?: Partial<SessionRecord> | null,
  ): Promise<void> {
    if (!this.prisma) return;
    try {
      const startedAt = record?.createdAt ? new Date(record.createdAt) : new Date();
      const lastSeenAt = record?.lastSeenAt ? new Date(record.lastSeenAt) : null;
      const lastActiveAt = record?.lastActiveAt ?? record?.lastSeenAt;
      await this.prisma.userSession.create({
        data: {
          userId,
          sessionId,
          deviceHash: record?.deviceHash ?? null,
          startedAt,
          lastSeenAt,
          lastActiveAt: lastActiveAt ? new Date(lastActiveAt) : null,
          endedAt: new Date(),
          endReason,
        },
      });
    } catch (error) {
      this.logger.warn(`session.history.failed user=${userId} session=${sessionId} ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }

  private async recordSessionEnds(
    userId: string,
    sessionIds: string[],
    endReason: SessionEndReason,
    records?: Map<string, SessionRecord>,
  ): Promise<void> {
    for (const id of sessionIds) {
      await this.recordSessionEnd(userId, id, endReason, records?.get(id) ?? null);
    }
  }

  private reasonFromScript(result: unknown): SessionEndReason | null {
    if (result === 2) return 'idle_timeout';
    if (result === 3) return 'expired';
    return null;
  }

  /**
   * Call after credentials are verified. A 4th session evicts the oldest.
   *
   * `deviceHash` names the device this session belongs to (M2-6-12A), so the
   * sessions list can say which browser each one is. It is optional: a session
   * with no device is still a session.
   */
  async createSession(
    userId: string,
    deviceHash?: string,
    options?: { rememberMe?: boolean },
  ): Promise<CreatedSession> {
    const sessionId = randomUUID();
    const refreshSecret = randomBytes(32).toString('base64url');
    const now = Date.now();
    const record: SessionRecord = {
      refreshHash: sha256(refreshSecret),
      createdAt: now,
      lastSeenAt: now,
      // A fresh session counts as active: the person just signed in.
      lastActiveAt: now,
      expiresAt: now + SESSION_ABSOLUTE_LIFETIME_SECONDS * 1000,
      ...(options?.rememberMe ? { idleTimeoutMs: SESSION_REMEMBER_IDLE_TIMEOUT_SECONDS * 1000 } : {}),
      ...(deviceHash ? { deviceHash } : {}),
    };

    // Snapshot records so evicted sessions can be recorded in history (M2-6-16C).
    let existing: Record<string, string> = {};
    try {
      existing = await this.redis.hgetall(sessionKey(userId));
    } catch {
      existing = {};
    }

    const evictedSessionIds = (await this.redis.eval(
      CREATE_SESSION_SCRIPT,
      1,
      sessionKey(userId),
      now,
      IDLE_TIMEOUT_MS,
      MAX_SESSIONS_PER_USER,
      sessionId,
      JSON.stringify(record),
      SESSION_ABSOLUTE_LIFETIME_SECONDS,
      deviceHash ?? '',
    )) as string[];
    if (evictedSessionIds?.length) {
      const records = new Map<string, SessionRecord>();
      for (const [id, raw] of Object.entries(existing)) {
        if (evictedSessionIds.includes(id)) {
          try { records.set(id, JSON.parse(raw) as SessionRecord); } catch { /* ignore */ }
        }
      }
      await this.announceEnded(userId, evictedSessionIds);
      await this.recordSessionEnds(userId, evictedSessionIds, 'evicted', records);
    }

    return {
      ...(await this.issueTokens(userId, sessionId, refreshSecret)),
      sessionId,
      evictedSessionIds,
    };
  }

  /**
   * Verifies the JWT, then requires a live session.
   *
   * `countsAsActivity` is false for a BACKGROUND request (M2-6-16A): it checks
   * the session but does not count as a user action, so polling alone cannot
   * keep an abandoned session alive. A user-initiated request counts and
   * moves lastActiveAt, at most once a minute.
   */
  async authenticate(
    accessToken: string,
    countsAsActivity = true,
  ): Promise<SessionPrincipal> {
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(accessToken);
    } catch (error) {
      if (error instanceof TokenExpiredError) {
        await this.revokeIfDead(accessToken);
      }
      throw new SessionExpiredException();
    }
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
      throw new SessionExpiredException();
    }

    const now = Date.now();
    let raw: string | null = null;
    try {
      raw = await this.redis.hget(sessionKey(payload.sub), payload.sid);
    } catch {
      raw = null;
    }
    const alive = await this.redis.eval(
      countsAsActivity ? TOUCH_ACTIVITY_SCRIPT : TOUCH_SESSION_SCRIPT,
      1,
      sessionKey(payload.sub),
      now,
      IDLE_TIMEOUT_MS,
      ...(countsAsActivity ? [SESSION_ACTIVITY_MIN_INTERVAL_MS, payload.sid] : [payload.sid]),
    );
    if (alive !== 1) {
      const reason = this.reasonFromScript(alive);
      if (reason && raw) {
        try { await this.recordSessionEnd(payload.sub, payload.sid, reason, JSON.parse(raw) as SessionRecord); } catch { /* ignore */ }
      }
      throw new SessionExpiredException();
    }

    return { userId: payload.sub, sessionId: payload.sid };
  }

  /**
   * Records that the person did something (M2-6-16A).
   *
   * The browser calls POST /api/session/activity after a scroll, click,
   * keypress, touch, page change or the tab becoming visible. It moves
   * lastActiveAt, so the idle timeout measures real activity and not polling.
   *
   * At most once a minute: a burst of clicks must not write to Redis on every
   * keystroke. Returns false when the session is gone or idle.
   */
  async recordActivity(userId: string, sessionId: string): Promise<boolean> {
    let raw: string | null = null;
    try { raw = await this.redis.hget(sessionKey(userId), sessionId); } catch { raw = null; }
    const alive = await this.redis.eval(
      TOUCH_ACTIVITY_SCRIPT,
      1,
      sessionKey(userId),
      Date.now(),
      IDLE_TIMEOUT_MS,
      SESSION_ACTIVITY_MIN_INTERVAL_MS,
      sessionId,
    );
    const reason = this.reasonFromScript(alive);
    if (reason && raw) {
      try { await this.recordSessionEnd(userId, sessionId, reason, JSON.parse(raw) as SessionRecord); } catch { /* ignore */ }
    }
    return alive === 1;
  }

  /**
   * Single-use: the presented refresh token is replaced by a new one. Using
   * an old one again revokes the whole session. Returns the session ids too
   * so the caller can audit the rotation; the controller strips them from the
   * HTTP response.
   */
  async refresh(refreshToken: string): Promise<RefreshedTokens> {
    const match = REFRESH_TOKEN_PATTERN.exec(refreshToken);
    if (!match) throw new SessionExpiredException();
    const [, userId, sessionId, presentedSecret] = match;

    let raw: string | null = null;
    try { raw = await this.redis.hget(sessionKey(userId), sessionId); } catch { raw = null; }
    const nextSecret = randomBytes(32).toString('base64url');
    const result = await this.redis.eval(
      ROTATE_REFRESH_SCRIPT,
      1,
      sessionKey(userId),
      Date.now(),
      IDLE_TIMEOUT_MS,
      sessionId,
      sha256(presentedSecret),
      sha256(nextSecret),
    );
    if (result !== 1) {
      const reason = this.reasonFromScript(result);
      if (reason && raw) {
        try { await this.recordSessionEnd(userId, sessionId, reason, JSON.parse(raw) as SessionRecord); } catch { /* ignore */ }
      }
      throw new SessionExpiredException();
    }

    return {
      userId,
      sessionId,
      ...(await this.issueTokens(userId, sessionId, nextSecret)),
    };
  }

  /**
   * Logout. The refresh token lives inside the session record, so deleting
   * the record revokes both at once.
   */
  async revoke(userId: string, sessionId: string, endReason: SessionEndReason = 'revoked'): Promise<void> {
    let raw: string | null = null;
    try { raw = await this.redis.hget(sessionKey(userId), sessionId); } catch { raw = null; }
    await this.redis.hdel(sessionKey(userId), sessionId);
    await this.announceEnded(userId, [sessionId]);
    if (raw) {
      try { await this.recordSessionEnd(userId, sessionId, endReason, JSON.parse(raw) as SessionRecord); } catch { await this.recordSessionEnd(userId, sessionId, endReason, null); }
    }
  }

  /**
   * Ends EVERY session for the user (M2-4-04 / TC_AUTH_016: a successful
   * password reset signs every device out). Deleting the whole hash kills the
   * access tokens too - SessionGuard requires a live record on every request.
   */
  async revokeAll(userId: string, endReason: SessionEndReason = 'revoked'): Promise<void> {
    let fields: Record<string, string> = {};
    try { fields = await this.redis.hgetall(sessionKey(userId)); } catch { fields = {}; }
    await this.redis.del(sessionKey(userId));
    await this.announceEnded(userId, null);
    const records = new Map<string, SessionRecord>();
    for (const [id, raw] of Object.entries(fields)) {
      try { records.set(id, JSON.parse(raw) as SessionRecord); } catch { /* ignore */ }
    }
    await this.recordSessionEnds(userId, Object.keys(fields), endReason, records);
  }

  /**
   * Tells every API instance that these sessions ended, so the browsers holding
   * them sign out now (SESSION_ENDED_CHANNEL). Best effort: the session is
   * already gone from Redis, so a failed announcement only means that browser
   * finds out on its next request, as before.
   */
  private async announceEnded(userId: string, sessionIds: string[] | null): Promise<void> {
    if (typeof this.redis.publish !== 'function') return;
    const message: SessionEndedMessage = { userId, sessionIds };
    try {
      await this.redis.publish(SESSION_ENDED_CHANNEL, JSON.stringify(message));
    } catch {
      // Ignored on purpose: see above.
    }
  }

  /** Session ids currently stored for a user, oldest first. */
  async listSessionIds(userId: string): Promise<string[]> {
    const fields = await this.redis.hgetall(sessionKey(userId));
    return Object.entries(fields)
      .map(([id, raw]) => ({ id, record: JSON.parse(raw) as SessionRecord }))
      .sort((a, b) => a.record.createdAt - b.record.createdAt)
      .map(({ id }) => id);
  }

  /**
   * The user's LIVE sessions, oldest first (M2-6-12A).
   *
   * A session is live while it is inside the idle window and before its
   * absolute cap - the same rule the guard applies, measured against the last
   * REAL user action (M2-6-16A). Dead sessions are not listed: they are
   * already rejected, so showing them would be noise.
   */
  async listSessions(userId: string): Promise<LiveSession[]> {
    const now = Date.now();
    const fields = await this.redis.hgetall(sessionKey(userId));
    return Object.entries(fields)
      .map(([id, raw]) => ({ id, record: JSON.parse(raw) as SessionRecord }))
      .filter(({ record }) => {
        const last = record.lastActiveAt ?? record.lastSeenAt;
        return now - last < IDLE_TIMEOUT_MS && now < record.expiresAt;
      })
      .sort((a, b) => a.record.createdAt - b.record.createdAt)
      .map(({ id, record }) => ({
        id,
        createdAt: new Date(record.createdAt),
        lastSeenAt: new Date(record.lastSeenAt),
        lastActiveAt: new Date(record.lastActiveAt ?? record.lastSeenAt),
        deviceHash: record.deviceHash,
      }));
  }

  /**
   * TC_AUTH_008 "token revoked": after 31 min idle the access token has also
   * expired, so it is rejected before the session is looked at. Without this
   * the dead session would linger in Redis until something else touched it.
   *
   * Only called for TokenExpiredError, which jsonwebtoken raises after the
   * algorithm and signature checks have passed - so decoding is safe here and
   * a forged token can never delete anyone's session. A session that is still
   * alive is left alone - the client just needs to refresh.
   */
  private async revokeIfDead(expiredToken: string): Promise<void> {
    const payload = this.jwt.decode<Partial<AccessTokenPayload>>(expiredToken);
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
      return;
    }

    let raw: string | null = null;
    try { raw = await this.redis.hget(sessionKey(payload.sub), payload.sid); } catch { raw = null; }
    const result = await this.redis.eval(
      REAP_SESSION_SCRIPT,
      1,
      sessionKey(payload.sub),
      Date.now(),
      IDLE_TIMEOUT_MS,
      payload.sid,
    );
    const reason = this.reasonFromScript(result);
    if (reason && raw) {
      try { await this.recordSessionEnd(payload.sub, payload.sid, reason, JSON.parse(raw) as SessionRecord); } catch { /* ignore */ }
    }
  }

  private async issueTokens(
    userId: string,
    sessionId: string,
    refreshSecret: string,
  ): Promise<IssuedTokens> {
    const payload: AccessTokenPayload = { sub: userId, sid: sessionId };
    const accessToken = await this.jwt.signAsync(payload);
    const { iat, exp } = this.jwt.decode<{ iat: number; exp: number }>(
      accessToken,
    );

    return {
      accessToken,
      refreshToken: `${userId}.${sessionId}.${refreshSecret}`,
      tokenType: 'Bearer',
      expiresIn: exp - iat,
    };
  }
}
