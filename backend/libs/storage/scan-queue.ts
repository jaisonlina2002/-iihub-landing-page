import { Prisma } from '../database/generated/prisma/client';
import type { PrismaService } from '../database/postgres/prisma.service';

/**
 * The shared rules of every background malware scan (resumes, logos; post
 * attachments keep their own copy of the same rules in attachment-scan.service).
 *
 * An upload is stored and its row written with scan_status 'pending'; the
 * request answers at once. A worker in the async container claims due rows
 * (FOR UPDATE SKIP LOCKED + a lease, so two workers never scan the same file
 * and a file held by a dead worker is retried), scans, and writes the result:
 *
 *   clean     served
 *   infected  never served; file removed; row and file gone 30 days later
 *   failed    could not be scanned (scanner down ~2 hours, file lost); never
 *             served; the person is told to upload again; gone 30 days later
 */

/** Scanner down: this many tries (about 2 hours with retryDelayMs) before 'failed'. */
export const MAX_SCAN_ATTEMPTS = 12;
/** How long a worker holds the rows it claimed. */
export const SCAN_LEASE_SECONDS = 300;
export const SCAN_BATCH = 20;
/** Infected and failed rows are deleted this long after the scan. */
export const SCANNED_RETENTION_DAYS = 30;
export const SCAN_INTERVAL_MS = 2_000;
export const PURGE_INTERVAL_MS = 6 * 60 * 60_000;

/** 10 s, 40 s, 90 s ... capped at 15 minutes. */
export function retryDelayMs(attempts: number): number {
  return Math.min(attempts * attempts * 10_000, 15 * 60_000);
}

export function scannedCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - SCANNED_RETENTION_DAYS * 86_400_000);
}

/** The tables with a background scan, and their key column. Identifiers come only from here. */
const QUEUES = {
  user_resumes: 'user_id',
  org_logos: 'id',
} as const;
export type ScanQueue = keyof typeof QUEUES;

export interface ClaimedScan {
  key: string;
  attempts: number;
}

/**
 * Claims up to `limit` due rows and counts the attempt. `onlyKeys` limits the
 * claim to those rows: tests running in parallel use it so one test never
 * scans another's uploads; the workers never pass it.
 */
export async function claimDueScans(
  prisma: PrismaService,
  queue: ScanQueue,
  limit = SCAN_BATCH,
  onlyKeys?: string[],
): Promise<ClaimedScan[]> {
  const table = Prisma.raw(`"${queue}"`);
  const key = Prisma.raw(`"${QUEUES[queue]}"`);
  const only = onlyKeys ? Prisma.sql`AND ${key} = ANY(${onlyKeys}::uuid[])` : Prisma.empty;
  return prisma.$queryRaw<ClaimedScan[]>(Prisma.sql`
    UPDATE ${table}
       SET scan_attempts = scan_attempts + 1,
           next_scan_at = now() + make_interval(secs => ${SCAN_LEASE_SECONDS})
     WHERE ${key} IN (
       SELECT ${key} FROM ${table}
        WHERE scan_status = 'pending' AND next_scan_at <= now() ${only}
        ORDER BY next_scan_at
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED)
    RETURNING ${key}::text AS "key", scan_attempts AS "attempts"`);
}

export type ScanResult = 'clean' | 'infected' | 'failed' | 'retry' | 'gone';
