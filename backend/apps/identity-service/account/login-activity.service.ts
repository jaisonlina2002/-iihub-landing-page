import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import { AuditService } from '../../../libs/audit/audit.service';
import { deviceLabel } from '../auth/session/device-label';
import { maskIp } from '../auth/session/device-ip';
import { SessionService } from '../auth/session/session.service';
import type { LiveSession } from '../auth/session/session.types';
import { GeoLocationService } from '../../../libs/common/ip-location/geo-location.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';

/**
 * Where the signed-in person is signed in, and how they got there
 * (M2-6-12A, M2-6-12B).
 *
 * Privacy (docs/legal/india-privacy-baseline.md):
 *   * Every read here is scoped to ONE user id, taken from the live session.
 *     Another person's sign-ins are never reachable.
 *   * The network address is masked before it leaves the server (IPv4 to a
 *     /24, IPv6 to a /48). The full address stays in audit_log, where it
 *     already lives for security investigations, and is never sent out.
 *   * The device label is browser + OS family, with no version.
 *   * The location is the city of the SHORTENED network, looked up on our own
 *     server when the page is read (GeoLocationService); nothing new is stored.
 */

/** A session as the person sees it in their settings. */
export interface SessionView {
  id: string;
  deviceId: string | null;
  device: string;
  maskedIp: string | null;
  /** "Chennai, Tamil Nadu, IN" from the shortened network; null when unknown. */
  location: string | null;
  createdAt: string;
  lastSeenAt: string;
  /** True for the session making the request. */
  current: boolean;
}

/** One sign-in event as the person sees it. */
export interface SignInEvent {
  id: string;
  /** success | failure */
  result: string;
  /** The action that produced the row: login, login_failed, login_otp_issued. */
  action: string;
  device: string;
  maskedIp: string | null;
  location: string | null;
  at: string;
}

/** How many sign-in events one page holds at most. */
export const LOGIN_ACTIVITY_LIMIT = 50;

@Injectable()
export class LoginActivityService {
  private readonly logger = new Logger(LoginActivityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Optional() private readonly geo?: GeoLocationService,
  ) {}

  /** The person's live sessions, with the device each belongs to. */
  async listSessions(userId: string, currentSessionId: string): Promise<SessionView[]> {
    const live: LiveSession[] = await this.sessions.listSessions(userId);
    if (live.length === 0) return [];

    // Sessions name a device by its hash. A session whose device was removed
    // keeps working but has no name to show, so it reads "Unknown device".
    const hashes = live.map((session) => session.deviceHash).filter((hash): hash is string => !!hash);
    const rows = hashes.length
      ? await this.prisma.userDevice.findMany({
          where: { userId, deviceHash: { in: hashes } },
          select: { id: true, deviceHash: true, label: true, maskedIp: true },
        })
      : [];
    const byDeviceHash = new Map(rows.map((row) => [row.deviceHash, row]));

    return live.map((session) => {
      const device = session.deviceHash ? byDeviceHash.get(session.deviceHash) : undefined;
      return {
        id: session.id,
        deviceId: device?.id ?? null,
        device: device?.label ?? 'Unknown device',
        maskedIp: device?.maskedIp ?? null,
        location: this.geo?.locate(device?.maskedIp) ?? null,
        createdAt: session.createdAt.toISOString(),
        lastSeenAt: session.lastSeenAt.toISOString(),
        current: session.id === currentSessionId,
      };
    });
  }

  /**
   * Ends one session. Its access token stops working at once, because the
   * session guard checks Redis on every request (TC_LOGIN_002).
   */
  async signOutSession(userId: string, sessionId: string, currentSessionId: string): Promise<void> {
    if (sessionId === currentSessionId) {
      // Signing out the session making the request is allowed but would look
      // like a failure to the caller, so it is refused with a clear reason.
      throw new NotFoundException('You cannot sign out the session you are using.');
    }
    const live = await this.sessions.listSessions(userId);
    if (!live.some((session) => session.id === sessionId)) {
      throw new NotFoundException('Session not found');
    }
    await this.sessions.revoke(userId, sessionId, 'signed_out');
    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'login_activity_session_revoked',
      entityType: 'user',
      entityId: userId,
      sessionId: currentSessionId,
    });
  }

  /** Ends every session except the one making the request. */
  async signOutOtherSessions(userId: string, currentSessionId: string): Promise<number> {
    const live = await this.sessions.listSessions(userId);
    let revoked = 0;
    for (const session of live) {
      if (session.id === currentSessionId) continue;
      await this.sessions.revoke(userId, session.id, 'signed_out');
      revoked += 1;
    }
    if (revoked > 0) {
      await this.audit.logAction({
        actorId: userId,
        actorType: 'user',
        action: 'login_activity_sessions_revoked',
        entityType: 'user',
        entityId: userId,
        sessionId: currentSessionId,
        newValue: { revoked },
      });
    }
    return revoked;
  }

  /**
   * The person's recent sign-ins, newest first, failures included
   * (TC_LOGIN_003).
   *
   * Read from audit_log, which already records every sign-in with its
   * outcome, network and browser. Only rows for THIS person are read, and
   * the network is masked on the way out.
   */
  async listSignIns(userId: string, limit = LOGIN_ACTIVITY_LIMIT): Promise<SignInEvent[]> {
    const rows = await this.prisma.auditLog.findMany({
      where: {
        actorId: userId,
        action: { in: ['login', 'login_failed', 'login_otp_issued'] },
      },
      orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
      take: Math.min(Math.max(limit, 1), LOGIN_ACTIVITY_LIMIT),
      select: {
        id: true,
        action: true,
        result: true,
        ipAddress: true,
        userAgent: true,
        timestamp: true,
      },
    });

    return rows.map((row) => {
      const maskedIp = maskIp(row.ipAddress);
      return {
        id: row.id,
        result: row.result,
        action: row.action,
        device: deviceLabel(row.userAgent),
        maskedIp,
        location: this.geo?.locate(maskedIp) ?? null,
        at: row.timestamp.toISOString(),
      };
    });
  }
}
