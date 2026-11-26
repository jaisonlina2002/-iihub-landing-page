import { Readable } from 'node:stream';

import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';

import { AuditService } from '../../../../libs/audit/audit.service';
import { runsBackgroundWork } from '../../../../libs/common/app-role';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import type Redis from 'ioredis';

import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { MALWARE_SCANNER, scanWithEvidence, type MalwareScanner, type ScanVerdict } from '../../../../libs/storage/malware-scanner';
import {
  backupActive,
  infectedColumns,
  legacyInfectedCutoff,
  sha256Hex,
  unjudgedCutoff,
  type ScanEvidence,
} from '../../../../libs/storage/quarantine';
import {
  claimDueScans,
  PURGE_INTERVAL_MS,
  retryDelayMs,
  SCAN_INTERVAL_MS,
  stalledBy,
  type ScanResult,
} from '../../../../libs/storage/scan-queue';
import { MEDIA_STORE } from '../../../media-service/media-store/media-assets.service';
import type { MediaStore } from '../../../media-service/media-store/media-store';
import { readResumeContent, resumePath } from './resume-files';

/**
 * The malware scan of uploaded resumes, in the async container (rules:
 * libs/storage/scan-queue.ts). The file was stored at upload with status
 * 'pending'; here it is read, scanned, and the row set clean, infected or
 * failed. An infected resume is KEPT where it is (private, never served: every
 * download requires 'clean') for 60 days with its SHA-256 and the detection,
 * as evidence (libs/storage/quarantine.ts). A re-upload during a scan is never touched: every
 * write is guarded by the storage reference that was scanned.
 */
@Injectable()
export class ResumeScanService {
  private readonly logger = new Logger(ResumeScanService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MALWARE_SCANNER) private readonly scanner: MalwareScanner,
    @Optional() @Inject(MEDIA_STORE) private readonly store?: MediaStore,
    @Optional() private readonly audit?: AuditService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  /** `onlyUserIds`: tests only (see claimDueScans). */
  async scanDue(limit?: number, onlyUserIds?: string[]): Promise<Map<string, ScanResult>> {
    const out = new Map<string, ScanResult>();
    for (const job of await claimDueScans(this.prisma, 'user_resumes', limit, onlyUserIds)) {
      out.set(job.key, await this.scanOne(job.key, job.attempts, job.createdAt).catch((error: unknown) => {
        this.logger.error(`resume.scan.error ${(error as Error).message.slice(0, 120)}`);
        return 'retry' as const;
      }));
    }
    return out;
  }

  /**
   * Deletes failed and stalled resumes 30 days after the scan, and infected
   * ones once their 60-day hold has passed (never while investigation_hold is
   * set), row and file. Skipped while a backup runs (backup boundary).
   */
  async purgeExpired(now: Date = new Date()): Promise<number> {
    if (await backupActive(this.redis)) return 0;
    const statuses = ['infected', 'failed', 'stalled'];
    const rows = await this.prisma.userResume.findMany({
      where: {
        OR: [
          { scanStatus: { in: ['failed', 'stalled'] }, scannedAt: { lt: unjudgedCutoff(now) } },
          { scanStatus: 'infected', investigationHold: false, quarantinedUntil: { lte: now } },
          { scanStatus: 'infected', investigationHold: false, quarantinedUntil: null, scannedAt: { lt: legacyInfectedCutoff(now) } },
        ],
      },
      select: { userId: true, storageRef: true },
      take: 500,
    });
    const removed: string[] = [];
    for (const row of rows) {
      try {
        if (this.store && row.storageRef) await this.store.remove(resumePath(row.storageRef));
        removed.push(row.userId);
      } catch (error) {
        this.logger.warn(`resume.purge.file_kept ${(error as Error).message.slice(0, 80)}`);
      }
    }
    if (removed.length === 0) return 0;
    const { count } = await this.prisma.userResume.deleteMany({
      where: { userId: { in: removed }, scanStatus: { in: statuses }, investigationHold: false },
    });
    return count;
  }

  private async scanOne(userId: string, attempts: number, createdAt: Date): Promise<ScanResult> {
    const row = await this.prisma.userResume.findUnique({
      where: { userId },
      select: { storageRef: true, content: true, scanStatus: true },
    });
    if (!row || (row.scanStatus !== 'pending' && row.scanStatus !== 'stalled')) return 'gone';
    const guard = { userId, scanStatus: row.scanStatus, storageRef: row.storageRef };

    let bytes: Uint8Array;
    try {
      bytes = await readResumeContent(this.store, row);
    } catch {
      this.logger.warn('resume.scan.file_gone');
      return this.finish(guard, userId, 'failed');
    }

    // SHA-256 of the exact bytes scanned; evidence kept for an infected file.
    const sha256 = sha256Hex(bytes);
    let verdict: ScanVerdict;
    let evidence: ScanEvidence = { detection: null, engine: null };
    try {
      const result = await scanWithEvidence(this.scanner, Readable.from([Buffer.from(bytes)]));
      verdict = result.verdict;
      evidence = { detection: result.detection, engine: result.engine };
    } catch (error) {
      this.logger.warn(`resume.scan.unavailable attempt=${attempts} ${(error as Error).message.slice(0, 80)}`);
      verdict = 'unavailable';
    }

    if (verdict === 'clean') return this.finish(guard, userId, 'clean', { sha256 });
    if (verdict === 'infected') {
      // Kept in place as evidence for 60 days; never served (downloads need 'clean').
      this.logger.warn('resume.scan.infected');
      return this.finish(guard, userId, 'infected', { sha256, evidence });
    }
    if (stalledBy(createdAt)) return this.finish(guard, userId, 'stalled');
    await this.prisma.userResume.updateMany({ where: guard, data: { nextScanAt: new Date(Date.now() + retryDelayMs(attempts)) } });
    return 'retry';
  }

  private async finish(
    guard: { userId: string; scanStatus: string; storageRef: string | null },
    userId: string,
    status: 'clean' | 'infected' | 'failed' | 'stalled',
    proof: { sha256?: string; evidence?: ScanEvidence } = {},
  ): Promise<ScanResult> {
    const now = new Date();
    const { count } = await this.prisma.userResume.updateMany({
      where: guard,
      data: {
        scanStatus: status,
        scannedAt: now,
        ...(proof.sha256 ? { sha256: proof.sha256, sha256Status: 'computed' } : {}),
        ...(status === 'infected' && proof.sha256
          ? infectedColumns(proof.sha256, proof.evidence ?? { detection: null, engine: null }, now)
          : {}),
      },
    });
    if (count === 0) return 'gone'; // replaced or removed meanwhile
    if (status !== 'clean' && this.audit) {
      await this.audit.logAction({
        actorId: userId,
        actorType: 'system',
        action: status === 'infected' ? 'resume_infected' : 'resume_scan_failed',
        entityType: 'user_resume',
        entityId: userId,
        newValue: {
          scanStatus: status,
          ...(status === 'infected'
            ? { sha256: proof.sha256 ?? null, detection: proof.evidence?.detection ?? null, engine: proof.evidence?.engine ?? null }
            : {}),
        },
      });
    }
    return status;
  }
}

/** Runs the resume scan every 2 seconds and the purge (30 days; infected 60) every 6 hours. Worker role only. */
@Injectable()
export class ResumeScanWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ResumeScanWorker.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private scanning = false;

  constructor(private readonly scans: ResumeScanService) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
    if (process.env.NODE_ENV === 'test' || process.env.RESUME_SCAN_WORKER === 'off') return;
    this.every(SCAN_INTERVAL_MS, async () => {
      if (this.scanning) return;
      this.scanning = true;
      try {
        await this.scans.scanDue();
      } finally {
        this.scanning = false;
      }
    });
    this.every(PURGE_INTERVAL_MS, () => this.scans.purgeExpired());
  }

  onModuleDestroy(): void {
    this.timers.forEach(clearInterval);
  }

  private every(ms: number, job: () => Promise<unknown>): void {
    const run = () => void job().catch((error: unknown) => this.logger.warn(`resume.scan.job.failed ${error instanceof Error ? error.message : 'unknown'}`));
    const timer = setInterval(run, ms);
    timer.unref();
    this.timers.push(timer);
  }
}
