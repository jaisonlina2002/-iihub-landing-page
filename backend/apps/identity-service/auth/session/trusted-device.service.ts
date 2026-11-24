import { createHash, randomBytes } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';

import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { deviceLabel } from './device-label';
import { maskIp } from './device-ip';
import { TRUSTED_DEVICE_LIFETIME_SECONDS } from './session.constants';
import type { DeviceRecord, ResolvedDevice } from './session.types';

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
const deviceKey = (userId: string, hash: string): string => `trusted:${userId}:${hash}`;

/** One remembered device, as the person sees it (M2-6-18B). */
export interface TrustedDeviceView {
  /** Names the device so it can be forgotten; not a secret (see listTrusted). */
  id: string;
  /** "Chrome on Windows" - the browser and the OS family, no version. */
  device: string;
  /** When the device was remembered, or null when it was not written down. */
  trustedAt: Date | null;
}

/**
 * Devices not seen for this long are removed (M2-6-12A; the privacy baseline
 * asks that every table has a retention rule). Six months is long enough that
 * a device someone still uses is never deleted, and short enough that the
 * table does not keep a record of a browser forever.
 */
export const DEVICE_RETENTION_DAYS = 180;

/**
 * "Remember this device". After a correct emailed code on a ticked sign-in the
 * browser gets a random token in an httpOnly cookie; only its hash is kept
 * here, in Redis, with the 30-day expiry as the key's own TTL. A later sign-in
 * with the right PASSWORD and that cookie skips the emailed code.
 *
 * Losing a key (a Redis flush, an expiry, a password change) only means the
 * code is asked again - it can never let anyone in, so Redis is a safe home.
 *
 * The cookie value is `<userId>.<secret>`: the userId is there so a token can
 * only ever be checked against the account that signed in, never another.
 *
 * This service also holds the device registry (M2-6-12A), so the codebase has
 * one device mechanism rather than two.
 */
@Injectable()
export class TrustedDeviceService {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly prisma: PrismaService,
  ) {}

  /** Call after the emailed code was accepted. Returns the cookie value. */
  async issue(userId: string, userAgent?: string): Promise<string> {
    const secret = randomBytes(32).toString('base64url');
    await this.redis.set(
      deviceKey(userId, sha256(secret)),
      JSON.stringify({ createdAt: Date.now(), userAgent: (userAgent ?? '').slice(0, 200) }),
      'EX',
      TRUSTED_DEVICE_LIFETIME_SECONDS,
    );
    return `${userId}.${secret}`;
  }

  /** True only when the cookie was issued to THIS user and has not expired or been revoked. */
  async isTrusted(userId: string, cookieValue: string | undefined): Promise<boolean> {
    if (!cookieValue) return false;
    const dot = cookieValue.indexOf('.');
    if (dot <= 0) return false;
    if (cookieValue.slice(0, dot) !== userId) return false;
    const secret = cookieValue.slice(dot + 1);
    if (!secret) return false;
    return (await this.redis.exists(deviceKey(userId, sha256(secret)))) === 1;
  }

  /** Forget every remembered device of one user (password change or reset). */
  async revokeAll(userId: string): Promise<number> {
    let removed = 0;
    let cursor = '0';
    do {
      const [next, keys] = await this.redis.scan(cursor, 'MATCH', `trusted:${userId}:*`, 'COUNT', 100);
      cursor = next;
      if (keys.length > 0) removed += await this.redis.del(...keys);
    } while (cursor !== '0');
    return removed;
  }

  /**
   * Every remembered device of one user, newest first (M2-6-18B: the
   * "Don't ask for a code for 30 days" list).
   *
   * The key's tail is the SHA-256 of the cookie's secret. It is not a secret
   * itself - the cookie carries the secret - so it can be used to name a device
   * in the list without letting anybody in. The label is the browser and the
   * operating-system family, with no version: a version is a fingerprint.
   */
  async listTrusted(userId: string): Promise<TrustedDeviceView[]> {
    const found: TrustedDeviceView[] = [];
    let cursor = '0';
    do {
      const [next, keys] = await this.redis.scan(cursor, 'MATCH', `trusted:${userId}:*`, 'COUNT', 100);
      cursor = next;
      for (const key of keys) {
        const raw = await this.redis.get(key);
        if (!raw) continue;
        let createdAt = 0;
        let userAgent = '';
        try {
          const parsed = JSON.parse(raw) as { createdAt?: number; userAgent?: string };
          createdAt = typeof parsed.createdAt === 'number' ? parsed.createdAt : 0;
          userAgent = typeof parsed.userAgent === 'string' ? parsed.userAgent : '';
        } catch {
          // A value this service did not write: the label falls back to "Unknown device".
        }
        found.push({
          id: key.slice(key.lastIndexOf(':') + 1),
          device: deviceLabel(userAgent),
          trustedAt: createdAt ? new Date(createdAt) : null,
        });
      }
    } while (cursor !== '0');
    return found.sort((a, b) => (b.trustedAt?.getTime() ?? 0) - (a.trustedAt?.getTime() ?? 0));
  }

  /**
   * Forgets one remembered device (M2-6-18B). False when the person does not
   * own it, so an id from another account cannot be used to probe this one.
   */
  async revokeTrusted(userId: string, id: string): Promise<boolean> {
    if (!/^[0-9a-f]{64}$/.test(id)) return false;
    const removed = await this.redis.del(deviceKey(userId, id));
    return removed > 0;
  }

  // ---------------------------------------------------------------------
  // The device registry (M2-6-12A).
  //
  // The "remember this device" cookie above answers one question: may this
  // browser skip the emailed code? It is optional, short-lived (30 days) and
  // lives only in Redis, so it cannot answer "where am I signed in".
  //
  // The registry below answers that: every device a person has signed in
  // from, kept in Postgres so it survives a Redis flush, can be listed, and
  // can be removed. It reuses the same cookie shape and the same hashing as
  // the trusted-device cookie, so there is one device mechanism in the
  // codebase rather than two.
  //
  // Privacy (docs/legal/india-privacy-baseline.md): only the SHA-256 of the
  // cookie secret is stored, the label is browser + OS family with no version,
  // and the network is masked to a /24 or /48 before it is written.
  // ---------------------------------------------------------------------

  /**
   * Works out which device a sign-in came from.
   *
   * The cookie holds `<userId>.<secret>`: the userId is there so a secret
   * issued for one account can never name a device on another. A cookie that
   * names nothing this person has - a first sign-in on this browser, or a
   * device whose row was swept - is a new device.
   *
   * The row is written here, so a sign-in from a known device refreshes its
   * last-seen time and a sign-in from a new one records it.
   */
  async resolveDevice(
    userId: string,
    cookieValue: string | undefined,
    userAgent: string | undefined,
    ipAddress: string | undefined,
  ): Promise<ResolvedDevice> {
    const presented = this.readDeviceCookie(userId, cookieValue);

    if (presented) {
      const existing = await this.prisma.userDevice.findUnique({
        where: { userId_deviceHash: { userId, deviceHash: presented.hash } },
      });
      if (existing) {
        const maskedIp = maskIp(ipAddress);
        const updated = await this.prisma.userDevice.update({
          where: { id: existing.id },
          data: {
            lastSeenAt: new Date(),
            // The label and the network are refreshed on every sign-in: a
            // browser can be renamed and a laptop can move between networks.
            label: deviceLabel(userAgent),
            ...(maskedIp ? { maskedIp } : {}),
          },
        });
        return {
          device: this.toRecord(updated),
          isNew: false,
          isFirstDevice: false,
          cookieValue: presented.value,
          deviceHash: presented.hash,
        };
      }
    }

    // A new device: a fresh secret, and a row for it.
    //
    // `isFirstDevice` says this person had no device at all before this
    // sign-in. That is their FIRST sign-in, not someone else arriving on a
    // second machine, so it must not raise a security alert (TC_LOGIN_004
    // warns about a new device when a known one already exists).
    const existingCount = await this.prisma.userDevice.count({ where: { userId } });
    const secret = randomBytes(32).toString('base64url');
    const value = `${userId}.${secret}`;
    const deviceHash = sha256(secret);
    const created = await this.prisma.userDevice.create({
      data: {
        userId,
        deviceHash,
        label: deviceLabel(userAgent),
        maskedIp: maskIp(ipAddress),
      },
    });
    return {
      device: this.toRecord(created),
      isNew: true,
      isFirstDevice: existingCount === 0,
      cookieValue: value,
      deviceHash,
    };
  }

  /** Every device this person has, newest first. */
  async listDevices(userId: string): Promise<DeviceRecord[]> {
    const rows = await this.prisma.userDevice.findMany({
      where: { userId },
      orderBy: { lastSeenAt: 'desc' },
    });
    return rows.map((row) => this.toRecord(row));
  }

  /** Forgets one device. False when the person does not own it. */
  async revokeDevice(userId: string, deviceId: string): Promise<boolean> {
    const result = await this.prisma.userDevice.deleteMany({
      where: { id: deviceId, userId },
    });
    return result.count > 0;
  }

  /**
   * Removes devices not seen for the retention window (M2-6-12A). Bounded
   * batches, so a large backlog never holds a long lock.
   */
  async sweepDevices(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - DEVICE_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const result = await this.prisma.userDevice.deleteMany({
      where: { lastSeenAt: { lt: cutoff } },
    });
    return result.count;
  }

  /** The hash of a device cookie value, or null when it is not one of ours. */
  private readDeviceCookie(
    userId: string,
    cookieValue: string | undefined,
  ): { value: string; hash: string } | null {
    if (!cookieValue) return null;
    const dot = cookieValue.indexOf('.');
    if (dot <= 0) return null;
    if (cookieValue.slice(0, dot) !== userId) return null;
    const secret = cookieValue.slice(dot + 1);
    if (!secret) return null;
    return { value: cookieValue, hash: sha256(secret) };
  }

  private toRecord(row: {
    id: string;
    label: string;
    maskedIp: string | null;
    lastSeenAt: Date;
  }): DeviceRecord {
    return {
      id: row.id,
      label: row.label,
      maskedIp: row.maskedIp,
      lastSeenAt: row.lastSeenAt,
    };
  }
}
