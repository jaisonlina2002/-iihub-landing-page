import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { AuditService } from '../../../../libs/audit/audit.service';
import { Prisma } from '../../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { MALWARE_SCANNER, type MalwareScanner, type ScanVerdict } from '../../../../libs/storage/malware-scanner';
import { OBJECT_STORAGE, type ObjectStorage } from '../../../../libs/storage/object-storage';

/** How long a worker holds the rows it claimed; if it dies, another retries after this. */
export const SCAN_LEASE_SECONDS = 300;
export const SCAN_BATCH = 20;
/** A scanner outage is retried with backoff for this long, then becomes 'stalled'. */
export const STALL_AFTER_DAYS = 3;
export const SCAN_RETRY_CAP_MS = 15 * 60_000;
/** One ERROR per ten minutes after three consecutive unavailable results. */
export const SCANNER_DOWN_ALERT_MS = 10 * 60_000;
export const SCANNER_DOWN_MIN_CONSECUTIVE = 3;
/** Infected, failed and stalled rows, and their files, are purged after this. */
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

  /** Deletes infected, failed and stalled rows (and their files) 30 days after the scan. */
  async purgeExpired(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - SCANNED_RETENTION_DAYS * 86_400_000);
    const rows = await this.prisma.postAttachment.findMany({
      where: { scanStatus: { in: ['infected', 'failed', 'stalled'] }, scannedAt: { lt: cutoff } },
      select: { id: true, storageRef: true, scanStatus: true },
      orderBy: { scannedAt: 'asc' },
      take: PURGE_BATCH,
    });
    for (const row of rows) {
      const area = row.scanStatus === 'infected' ? 'infected' : 'quarantine';
      await this.storage.remove(area, row.storageRef).catch(() => undefined);
    }
    if (rows.length === 0) return 0;
    const { count } = await this.prisma.postAttachment.deleteMany({
      where: { id: { in: rows.map((r) => r.id) }, scanStatus: { in: ['infected', 'failed', 'stalled'] } },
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

    let verdict: ScanVerdict;
    try {
      verdict = await this.scanner.scan(await this.storage.read('quarantine', row.storage_ref));
    } catch (error) {
      return this.unavailable(row, (error as Error).message);
    }
    if (verdict === 'unavailable') return this.unavailable(row, 'scanner returned unavailable');

    if (verdict === 'clean') {
      try {
        await this.storage.move(row.storage_ref, 'quarantine', 'clean');
      } catch (error) {
        return this.storageError(row, error);
      }
      return this.finish(row, 'clean');
    }
    await this.storage.move(row.storage_ref, 'quarantine', 'infected').catch(async () => {
      // Never leave an infected file where it could be scanned "clean" later.
      await this.storage.remove('quarantine', row.storage_ref).catch(() => undefined);
    });
    this.logger.warn(`attachment.scan.infected id=${row.id} post=${row.post_id}`);
    return this.finish(row, 'infected');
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
  ): Promise<ScanOutcome> {
    // A clean result ends a possible outage: the alert counter starts over.
    if (status === 'clean' || status === 'infected') this.consecutiveUnavailable = 0;
    const { count } = await this.prisma.postAttachment.updateMany({
      where: { id: row.id, scanStatus: { in: ['pending', 'stalled'] } },
      data: {
        scanStatus: status,
        scannedAt: new Date(),
        ...(status === 'clean'
          ? { lastScanError: null, lastScanErrorAt: null }
          : { lastScanError: (reason ?? status).slice(0, 300), lastScanErrorAt: new Date() }),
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
        newValue: { scanStatus: status, postId: row.post_id, reason: reason ?? status },
      });
    }
    return status;
  }
}
