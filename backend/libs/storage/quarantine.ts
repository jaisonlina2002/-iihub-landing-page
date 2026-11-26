import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';

import type Redis from 'ioredis';

/**
 * Infected-file evidence and retention, shared by every scanned upload
 * (post attachments, resumes, organisation logo files, images).
 * Plan: docs/architecture/media/05-media-pipeline-and-backup-plan-2026-11-26.md §8-§10.
 *
 *  - A file ClamAV calls infected is KEPT, private and never served, for
 *    INFECTED_RETENTION_DAYS (approved: 60), with its SHA-256, the detection
 *    name and the scanner/definitions version, so a detection can be reviewed,
 *    reported or released after a clean rescan.
 *  - A file the scanner could not judge (unavailable, stalled) is NOT
 *    infected: it keeps the existing 30-day rule and never enters the infected
 *    area.
 *  - investigation_hold = true stops the purge (legal hold / open case).
 */
export const INFECTED_RETENTION_DAYS = 60;

/** Failed (file gone) and stalled rows: unchanged 30-day rule. */
export const UNJUDGED_RETENTION_DAYS = 30;

const DAY_MS = 86_400_000;

export function infectedHoldUntil(now: Date = new Date()): Date {
  return new Date(now.getTime() + INFECTED_RETENTION_DAYS * DAY_MS);
}

/** Rows scanned before quarantined_until existed: 60 days from the scan. */
export function legacyInfectedCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - INFECTED_RETENTION_DAYS * DAY_MS);
}

export function unjudgedCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - UNJUDGED_RETENTION_DAYS * DAY_MS);
}

export function sha256Hex(content: Buffer | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

/** Reads a stream to the end and returns its SHA-256 (the stream is consumed). */
export async function sha256OfStream(stream: Readable): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of stream) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** What the scanner said about an infected file. Null when it could not say. */
export interface ScanEvidence {
  detection: string | null;
  engine: string | null;
}

/** The columns written when a file is found infected (same names on every table). */
export function infectedColumns(sha256: string, evidence: ScanEvidence, now: Date = new Date()) {
  return {
    sha256,
    sha256Status: 'computed',
    scanEngine: evidence.engine?.slice(0, 80) ?? null,
    scanDetection: evidence.detection?.slice(0, 128) ?? null,
    quarantinedUntil: infectedHoldUntil(now),
  };
}

/**
 * Backup boundary (plan §13-§14). While infra/server/i2hub-backup holds this
 * key, no job deletes or moves an existing media file, so every database row
 * in the dump still has its file in the archive. Uploads keep working: they
 * only add files under new random keys. The key has a 30-minute expiry, so a
 * killed backup can never block clean-up for longer.
 */
export const BACKUP_LEASE_KEY = 'media:maintenance:backup_active';

/**
 * True while a backup runs. Redis unreachable counts as "running": a skipped
 * clean-up only waits for the next cycle, a deletion during a backup breaks it.
 * No Redis client at all (unit tests, tools) means no backup can be running.
 */
export async function backupActive(redis?: Pick<Redis, 'exists'> | null): Promise<boolean> {
  if (!redis) return false;
  try {
    return (await redis.exists(BACKUP_LEASE_KEY)) === 1;
  } catch {
    return true;
  }
}
