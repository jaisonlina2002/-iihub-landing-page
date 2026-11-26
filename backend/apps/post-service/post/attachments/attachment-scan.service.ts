import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { AuditService } from '../../../../libs/audit/audit.service';
import { Prisma } from '../../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import type Redis from 'ioredis';

import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { MALWARE_SCANNER, scanWithEvidence, type MalwareScanner, type ScanResult } from '../../../../libs/storage/malware-scanner';
import { OBJECT_STORAGE, type ObjectStorage } from '../../../../libs/storage/object-storage';
import {
  backupActive,
  infectedColumns,
  legacyInfectedCutoff,
  sha256OfStream,
  unjudgedCutoff,
  type ScanEvidence,
} from '../../../../libs/storage/quarantine';

/** How long a worker holds the rows it claimed; if it dies, another retries after this. */
export const SCAN_LEASE_SECONDS = 300;
export const SCAN_BATCH = 20;
/** A scanner outage is retried with backoff for this long, then becomes 'stalled'. */
export const STALL_AFTER_DAYS = 3;
export const SCAN_RETRY_CAP_MS = 15 * 60_000;
/** One ERROR per ten minutes after three consecutive unavailable results. */
export const SCANNER_DOWN_ALERT_MS = 10 * 60_000;
export const SCANNER_DOWN_MIN_CONSECUTIVE = 3;
/** Failed and stalled rows, and their files, are purged after this (infected: 60 days, libs/storage/quarantine.ts). */
export const SCANNED_RETENTION_DAYS = 30;
export const PURGE_BATCH = 500;

interface Claimed {
  id: string;
  post_id: string;
  storage_ref: string;
  uploaded_by: string;
  scan_attempts: number;
  created_at: Date;
}

export type ScanOutcome = 'clean' | 'infected' | 'failed' | 'stalled' | 'retry' | 'gone';

/**
 * The malware scan of post attachments runs in the async container
 * (AttachmentScanWorker), never inside the upload request.
 *
 * Rows wait with scan_status 'pending'. scanDue() claims due rows with
 * FOR UPDATE SKIP LOCKED and a lease. An unreachable scanner is NOT a failure:
 * the row stays pending (later 'stalled' after three days), the file stays in
 * quarantine, and the reason is recorded for support. 'failed' is reserved for
 * a missing or unreadable file; 'infected' is moved to infected storage.
 */
@Injectable()
export class AttachmentScanService {
  private readonly logger = new Logger(AttachmentScanService.name);
  private consecutiveUnavailable = 0;
  private lastScannerDownAlertAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(MALWARE_SCANNER) private readonly scanner: MalwareScanner,
    @Optional() private readonly audit?: AuditService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  /** Scans what is due. Returns each claimed row's outcome (tests and logs). */
  /** `onlyPostIds`: tests only, so tests running in parallel never scan each other's files. */
  async scanDue(limit = SCAN_BATCH, onlyPostIds?: string[]): Promise<Map<string, ScanOutcome>> {
    const only = onlyPostIds ? Prisma.sql`AND post_id = ANY(${onlyPostIds}::uuid[])` : Prisma.empty;
    const claimed = await this.prisma.$queryRaw<Claimed[]>(Prisma.sql`
      UPDATE post_attachments
         SET scan_attempts = scan_attempts + 1,
             next_scan_at = now() + make_interval(secs => ${SCAN_LEASE_SECONDS})
       WHERE id IN (
         SELECT id FROM post_attachments
          WHERE scan_status IN ('pending', 'stalled') AND next_scan_at <= now() ${only}
          ORDER BY next_scan_at
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED)
      RETURNING id, post_id, storage_ref, uploaded_by, scan_attempts, created_at`);

    const outcomes = new Map<string, ScanOutcome>();
    for (const row of claimed) {
      outcomes.set(row.id, await this.scanOne(row).catch((error: unknown) => {
        this.logger.error(`attachment.scan.error id=${row.id} ${(error as Error).message}`);
        return this.unavailable(row, (error as Error).message);
      }));
    }
    return outcomes;
  }

  /**
   * Deletes failed and stalled rows 30 days after the scan, and infected rows
   * once their 60-day hold has passed (never while investigation_hold is set),
   * with their files. Skipped entirely while a backup runs (backup boundary).
   * A row is deleted only after its file is gone, so a failed removal retries.
   */
  async purgeExpired(now: Date = new Date()): Promise<number> {
    if (await backupActive(this.redis)) return 0;
    const rows = await this.prisma.postAttachment.findMany({
      where: {
        OR: [
          { scanStatus: { in: ['failed', 'stalled'] }, scannedAt: { lt: unjudgedCutoff(now) } },
          { scanStatus: 'infected', investigationHold: false, quarantinedUntil: { lte: now } },
          // Detected before quarantined_until existed: 60 days from the scan.
          { scanStatus: 'infected', investigationHold: false, quarantinedUntil: null, scannedAt: { lt: legacyInfectedCutoff(now) } },
        ],
      },
      select: { id: true, storageRef: true },
      orderBy: { scannedAt: 'asc' },
      take: PURGE_BATCH,
    });
    const removed: string[] = [];
    for (const row of rows) {
      try {
        // An infected file may still sit in quarantine if its move failed.
        await this.storage.remove('infected', row.storageRef);
        await this.storage.remove('quarantine', row.storageRef);
        removed.push(row.id);
      } catch (error) {
        this.logger.warn(`attachment.purge.file_kept id=${row.id} ${(error as Error).message.slice(0, 80)}`);
      }
    }
    if (removed.length === 0) return 0;
    const { count } = await this.prisma.postAttachment.deleteMany({
      where: { id: { in: removed }, scanStatus: { in: ['infected', 'failed', 'stalled'] }, investigationHold: false },
    });
    return count;
  }

  private async scanOne(row: Claimed): Promise<ScanOutcome> {
    // A file already in the clean area was scanned before the queue existed.
    if (await this.storage.exists('clean', row.storage_ref)) return this.finish(row, 'clean');
    // The waiting file is gone (deleted by hand, disk replaced). This IS a
    // real failure: there is nothing left to scan.
    if (!(await this.storage.exists('quarantine', row.storage_ref))) {
      this.logger.warn(`attachment.scan.file_gone id=${row.id}`);
      return this.finish(row, 'failed', 'file_gone');
    }

    // The SHA-256 of the exact bytes that are scanned (read once more: the
    // file is at most 50 MB and local). Stored for clean and infected files.
    let sha256: string;
    let result: ScanResult;
    try {
      sha256 = await sha256OfStream(await this.storage.read('quarantine', row.storage_ref));
      result = await scanWithEvidence(this.scanner, await this.storage.read('quarantine', row.storage_ref));
    } catch (error) {
      return this.unavailable(row, (error as Error).message);
    }
    if (result.verdict === 'unavailable') return this.unavailable(row, 'scanner returned unavailable');

    if (result.verdict === 'clean') {
      try {
        await this.storage.move(row.storage_ref, 'quarantine', 'clean');
      } catch (error) {
        return this.storageError(row, error);
      }
      return this.finish(row, 'clean', undefined, { sha256 });
    }
    // Infected: the file goes to the persistent infected hold (never served),
    // THEN the row records it, so a row never points at a missing file. If the
    // move fails the file stays in quarantine, still never served (the row is
    // 'infected'), and the purge removes it from either place.
    await this.storage.move(row.storage_ref, 'quarantine', 'infected').catch((error: unknown) => {
      this.logger.error(`attachment.scan.infected_move_failed id=${row.id} ${(error as Error).message.slice(0, 80)}`);
    });
    this.logger.warn(`attachment.scan.infected id=${row.id} post=${row.post_id}`);
    const evidence: ScanEvidence = { detection: result.detection, engine: result.engine };
    return this.finish(row, 'infected', result.detection ?? 'infected', { sha256, evidence });
  }

  /** Scanner unreachable: retry with capped backoff, keep the file, never fail it. */
  private async unavailable(row: Claimed, reason: string): Promise<ScanOutcome> {
    this.consecutiveUnavailable += 1;
    const now = Date.now();
    if (
      this.consecutiveUnavailable >= SCANNER_DOWN_MIN_CONSECUTIVE &&
      now - this.lastScannerDownAlertAt >= SCANNER_DOWN_ALERT_MS
    ) {
      this.logger.error(
        `attachment.scan.scanner_down consecutive=${this.consecutiveUnavailable} last=${reason.slice(0, 300)}`,
      );
      this.lastScannerDownAlertAt = now;
    }
    return this.retryLater(row, reason || 'scanner unavailable');
  }

  /**
   * The scan finished but the file could not be moved out of the waiting area
   * (disk full, permissions, a bug). Not a scanner outage: it is logged as an
   * error every time, the reason starts with "storage:", and the row is
   * retried like an outage. The file stays where it is.
   */
  private async storageError(row: Claimed, error: unknown): Promise<ScanOutcome> {
    const reason = `storage: ${(error as Error)?.message ?? 'unknown error'}`;
    this.logger.error(`attachment.scan.storage_error id=${row.id} ${reason.slice(0, 300)}`);
    return this.retryLater(row, reason);
  }

  /** Retry with capped backoff; after three days the row becomes 'stalled' (still retried). */
  private async retryLater(row: Claimed, reason: string): Promise<ScanOutcome> {
    const now = Date.now();
    const error = reason.slice(0, 300);
    const ageMs = now - row.created_at.getTime();
    if (ageMs >= STALL_AFTER_DAYS * 86_400_000) {
      this.logger.warn(`attachment.scan.stalled id=${row.id} reason=${error}`);
      return this.finish(row, 'stalled', error);
    }
    // 10 s, 40 s, 90 s ... capped at 15 minutes. scan_attempts stays a counter.
    const waitMs = Math.min(row.scan_attempts * row.scan_attempts * 10_000, SCAN_RETRY_CAP_MS);
    await this.prisma.postAttachment.updateMany({
      where: { id: row.id, scanStatus: { in: ['pending', 'stalled'] } },
      data: {
        nextScanAt: new Date(now + waitMs),
        lastScanError: error,
        lastScanErrorAt: new Date(now),
      },
    });
    return 'retry';
  }

  private async finish(
    row: Claimed,
    status: 'clean' | 'infected' | 'failed' | 'stalled',
    reason?: string,
    proof: { sha256?: string; evidence?: ScanEvidence } = {},
  ): Promise<ScanOutcome> {
    // A clean result ends a possible outage: the alert counter starts over.
    if (status === 'clean' || status === 'infected') this.consecutiveUnavailable = 0;
    const now = new Date();
    const { count } = await this.prisma.postAttachment.updateMany({
      where: { id: row.id, scanStatus: { in: ['pending', 'stalled'] } },
      data: {
        scanStatus: status,
        scannedAt: now,
        ...(status === 'clean'
          ? { lastScanError: null, lastScanErrorAt: null }
          : { lastScanError: (reason ?? status).slice(0, 300), lastScanErrorAt: now }),
        ...(proof.sha256 ? { sha256: proof.sha256, sha256Status: 'computed' } : {}),
        ...(status === 'infected' && proof.sha256
          ? infectedColumns(proof.sha256, proof.evidence ?? { detection: null, engine: null }, now)
          : {}),
      },
    });
    if (count === 0) return 'gone'; // removed by its author meanwhile; the sweep removes the file
    if (status === 'infected' || status === 'failed') {
      await this.audit?.logAction({
        actorId: row.uploaded_by,
        actorType: 'system',
        action: status === 'infected' ? 'attachment_infected' : 'attachment_scan_failed',
        entityType: 'post_attachment',
        entityId: row.id,
        newValue: {
          scanStatus: status,
          postId: row.post_id,
          reason: reason ?? status,
          ...(status === 'infected'
            ? { sha256: proof.sha256 ?? null, detection: proof.evidence?.detection ?? null, engine: proof.evidence?.engine ?? null }
            : {}),
        },
      });
    }
    return status;
  }
}
