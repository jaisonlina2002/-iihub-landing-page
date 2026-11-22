import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { AuditService } from '../../../../libs/audit/audit.service';
import { Prisma } from '../../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { MALWARE_SCANNER, type MalwareScanner, type ScanVerdict } from '../../../../libs/storage/malware-scanner';
import { OBJECT_STORAGE, type ObjectStorage } from '../../../../libs/storage/object-storage';

/** Scanner down: tried this many times (about 2 hours with the waits below) before the file is marked failed. */
export const MAX_SCAN_ATTEMPTS = 12;
/** How long a worker holds the rows it claimed; if it dies, another retries after this. */
export const SCAN_LEASE_SECONDS = 300;
export const SCAN_BATCH = 20;
/** Infected and failed rows, and their files, are deleted this long after the scan. */
export const SCANNED_RETENTION_DAYS = 30;
export const PURGE_BATCH = 500;

interface Claimed {
  id: string;
  post_id: string;
  storage_ref: string;
  uploaded_by: string;
  scan_attempts: number;
}

export type ScanOutcome = 'clean' | 'infected' | 'failed' | 'retry' | 'gone';

/**
 * The malware scan of post attachments, run by the async container
 * (AttachmentScanWorker), never inside the upload request.
 *
 * Rows wait with scan_status 'pending'. scanDue() claims due rows with
 * FOR UPDATE SKIP LOCKED and a lease, so several workers never scan the same
 * file and a file held by a dead worker is retried. The verdict moves the file
 * (quarantine -> clean | infected) and is written to the row; anything that goes
 * wrong leaves the file unusable, never accidentally clean.
 */
@Injectable()
export class AttachmentScanService {
  private readonly logger = new Logger(AttachmentScanService.name);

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
          WHERE scan_status = 'pending' AND next_scan_at <= now() ${only}
          ORDER BY next_scan_at
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED)
      RETURNING id, post_id, storage_ref, uploaded_by, scan_attempts`);

    const outcomes = new Map<string, ScanOutcome>();
    for (const row of claimed) {
      outcomes.set(row.id, await this.scanOne(row).catch((error: unknown) => {
        this.logger.error(`attachment.scan.error id=${row.id} ${(error as Error).message}`);
        return this.retryOrFail(row);
      }));
    }
    return outcomes;
  }

  /** Deletes infected and failed rows (and their files) 30 days after the scan. */
  async purgeExpired(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - SCANNED_RETENTION_DAYS * 86_400_000);
    const rows = await this.prisma.postAttachment.findMany({
      where: { scanStatus: { in: ['infected', 'failed'] }, scannedAt: { lt: cutoff } },
      select: { id: true, storageRef: true, scanStatus: true },
      orderBy: { scannedAt: 'asc' },
      take: PURGE_BATCH,
    });
    for (const row of rows) {
      await this.storage.remove(row.scanStatus === 'infected' ? 'infected' : 'quarantine', row.storageRef).catch(() => undefined);
    }
    if (rows.length === 0) return 0;
    const { count } = await this.prisma.postAttachment.deleteMany({
      where: { id: { in: rows.map((r) => r.id) }, scanStatus: { in: ['infected', 'failed'] } },
    });
    return count;
  }

  private async scanOne(row: Claimed): Promise<ScanOutcome> {
    // Rows from before the scan moved here were scanned at upload: a file
    // already in the clean area is clean.
    if (await this.storage.exists('clean', row.storage_ref)) return this.finish(row, 'clean');
    // The waiting area is a RAM disk on staging: a restart of every backend
    // container empties it. The author is told to upload again.
    if (!(await this.storage.exists('quarantine', row.storage_ref))) {
      this.logger.warn(`attachment.scan.file_gone id=${row.id}`);
      return this.finish(row, 'failed');
    }

    let verdict: ScanVerdict;
    try {
      verdict = await this.scanner.scan(await this.storage.read('quarantine', row.storage_ref));
    } catch (error) {
      this.logger.warn(`attachment.scan.unavailable id=${row.id} attempt=${row.scan_attempts} ${(error as Error).message}`);
      verdict = 'unavailable';
    }
    if (verdict === 'unavailable') return this.retryOrFail(row);

    if (verdict === 'clean') {
      await this.storage.move(row.storage_ref, 'quarantine', 'clean');
      return this.finish(row, 'clean');
    }
    await this.storage.move(row.storage_ref, 'quarantine', 'infected').catch(async () => {
      // Never leave an infected file where it could be scanned "clean" later.
      await this.storage.remove('quarantine', row.storage_ref).catch(() => undefined);
    });
    this.logger.warn(`attachment.scan.infected id=${row.id} post=${row.post_id}`);
    return this.finish(row, 'infected');
  }

  private async finish(row: Claimed, status: 'clean' | 'infected' | 'failed'): Promise<ScanOutcome> {
    const { count } = await this.prisma.postAttachment.updateMany({
      where: { id: row.id, scanStatus: 'pending' },
      data: { scanStatus: status, scannedAt: new Date() },
    });
    if (count === 0) return 'gone'; // removed by its author meanwhile; the sweep removes the file
    if (status !== 'clean' && this.audit) {
      await this.audit.logAction({
        actorId: row.uploaded_by,
        actorType: 'system',
        action: status === 'infected' ? 'attachment_infected' : 'attachment_scan_failed',
        entityType: 'post_attachment',
        entityId: row.id,
        newValue: { scanStatus: status, postId: row.post_id },
      });
    }
    return status;
  }

  private async retryOrFail(row: Claimed): Promise<ScanOutcome> {
    if (row.scan_attempts >= MAX_SCAN_ATTEMPTS) {
      await this.storage.remove('quarantine', row.storage_ref).catch(() => undefined);
      return this.finish(row, 'failed');
    }
    // 10 s, 40 s, 90 s ... capped at 15 minutes
    const waitMs = Math.min(row.scan_attempts * row.scan_attempts * 10_000, 15 * 60_000);
    await this.prisma.postAttachment.updateMany({
      where: { id: row.id, scanStatus: 'pending' },
      data: { nextScanAt: new Date(Date.now() + waitMs) },
    });
    return 'retry';
  }
}
