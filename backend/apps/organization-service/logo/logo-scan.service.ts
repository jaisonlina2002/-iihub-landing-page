import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';

import { AuditService } from '../../../libs/audit/audit.service';
import { runsBackgroundWork } from '../../../libs/common/app-role';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import type Redis from 'ioredis';

import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { MALWARE_SCANNER, scanWithEvidence, type MalwareScanner } from '../../../libs/storage/malware-scanner';
import {
  backupActive,
  infectedColumns,
  legacyInfectedCutoff,
  sha256OfStream,
  unjudgedCutoff,
  type ScanEvidence,
} from '../../../libs/storage/quarantine';
import type { ObjectStorage } from '../../../libs/storage/object-storage';
import {
  claimDueScans,
  PURGE_INTERVAL_MS,
  retryDelayMs,
  SCAN_INTERVAL_MS,
  stalledBy,
  type ScanResult,
} from '../../../libs/storage/scan-queue';
import { LOGO_OBJECT_STORAGE } from '../../../libs/storage/storage.module';
import { OrgLogoService } from './org-logo.service';

/**
 * The malware scan of organisation and institution logos, in the async
 * container (rules: libs/storage/scan-queue.ts). A clean logo moves to the
 * clean area and the public page is pointed at it; an infected one moves to
 * the infected area and is never shown. Writes are guarded by the storage
 * reference that was scanned, so a new upload during a scan is left alone.
 */
@Injectable()
export class LogoScanService {
  private readonly logger = new Logger(LogoScanService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly logos: OrgLogoService,
    @Inject(LOGO_OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(MALWARE_SCANNER) private readonly scanner: MalwareScanner,
    @Optional() private readonly audit?: AuditService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  /** `onlyIds`: tests only (see claimDueScans). */
  async scanDue(limit?: number, onlyIds?: string[]): Promise<Map<string, ScanResult>> {
    const out = new Map<string, ScanResult>();
    for (const job of await claimDueScans(this.prisma, 'org_logos', limit, onlyIds)) {
      out.set(job.key, await this.scanOne(job.key, job.attempts, job.createdAt).catch((error: unknown) => {
        this.logger.error(`logo.scan.error id=${job.key} ${(error as Error).message.slice(0, 120)}`);
        return 'retry' as const;
      }));
    }
    return out;
  }

  /**
   * Deletes failed and stalled logos 30 days after the scan, and infected
   * ones once their 60-day hold has passed (never while investigation_hold is
   * set), row and file. Skipped while a backup runs (backup boundary).
   */
  async purgeExpired(now: Date = new Date()): Promise<number> {
    if (await backupActive(this.redis)) return 0;
    const statuses = ['infected', 'failed', 'stalled'];
    const rows = await this.prisma.orgLogo.findMany({
      where: {
        OR: [
          { scanStatus: { in: ['failed', 'stalled'] }, scannedAt: { lt: unjudgedCutoff(now) } },
          { scanStatus: 'infected', investigationHold: false, quarantinedUntil: { lte: now } },
          { scanStatus: 'infected', investigationHold: false, quarantinedUntil: null, scannedAt: { lt: legacyInfectedCutoff(now) } },
        ],
      },
      select: { id: true, storageRef: true },
      take: 500,
    });
    const removed: string[] = [];
    for (const row of rows) {
      try {
        for (const area of ['quarantine', 'infected'] as const) await this.storage.remove(area, row.storageRef);
        removed.push(row.id);
      } catch (error) {
        this.logger.warn(`logo.purge.file_kept id=${row.id} ${(error as Error).message.slice(0, 80)}`);
      }
    }
    if (removed.length === 0) return 0;
    const { count } = await this.prisma.orgLogo.deleteMany({
      where: { id: { in: removed }, scanStatus: { in: statuses }, investigationHold: false },
    });
    return count;
  }

  private async scanOne(id: string, attempts: number, createdAt: Date): Promise<ScanResult> {
    const row = await this.prisma.orgLogo.findUnique({
      where: { id },
      select: { storageRef: true, scanStatus: true, accountType: true, accountId: true, uploadedBy: true },
    });
    if (!row || (row.scanStatus !== 'pending' && row.scanStatus !== 'stalled')) return 'gone';
    const guard = { id, scanStatus: row.scanStatus, storageRef: row.storageRef };

    // Logos from before the scan moved here were scanned at upload.
    if (await this.storage.exists('clean', row.storageRef)) return this.finish(guard, row, 'clean');
    if (!(await this.storage.exists('quarantine', row.storageRef))) {
      this.logger.warn(`logo.scan.file_gone id=${id}`);
      return this.finish(guard, row, 'failed');
    }

    // SHA-256 of the exact bytes scanned; evidence kept for an infected file.
    let verdict: 'clean' | 'infected' | 'unavailable' = 'unavailable';
    let sha256: string | undefined;
    let evidence: ScanEvidence = { detection: null, engine: null };
    try {
      sha256 = await sha256OfStream(await this.storage.read('quarantine', row.storageRef));
      const result = await scanWithEvidence(this.scanner, await this.storage.read('quarantine', row.storageRef));
      verdict = result.verdict;
      evidence = { detection: result.detection, engine: result.engine };
    } catch (error) {
      this.logger.warn(`logo.scan.unavailable id=${id} attempt=${attempts} ${(error as Error).message.slice(0, 80)}`);
      verdict = 'unavailable';
    }

    if (verdict === 'clean') {
      try {
        await this.storage.move(row.storageRef, 'quarantine', 'clean');
      } catch (error) {
        // Scanned clean but not moved (disk full, permissions): a storage
        // error, not a scanner outage. Logged every time; retried like one.
        this.logger.error(`logo.scan.storage_error id=${id} ${(error as Error).message.slice(0, 200)}`);
        return this.retryLater(guard, row, attempts, createdAt);
      }
      return this.finish(guard, row, 'clean', { sha256 });
    }
    if (verdict === 'infected') {
      this.logger.warn(`logo.scan.infected id=${id}`);
      // To the persistent infected hold first, then the row. A failed move
      // leaves it in quarantine, never served; the purge looks in both.
      await this.storage.move(row.storageRef, 'quarantine', 'infected').catch((error: unknown) => {
        this.logger.error(`logo.scan.infected_move_failed id=${id} ${(error as Error).message.slice(0, 80)}`);
      });
      return this.finish(guard, row, 'infected', { sha256, evidence });
    }
    return this.retryLater(guard, row, attempts, createdAt);
  }

  /** Retry with capped backoff; after three days the logo becomes 'stalled' (still retried). */
  private async retryLater(
    guard: { id: string; scanStatus: string; storageRef: string },
    row: { accountType: string; accountId: string; uploadedBy: string },
    attempts: number,
    createdAt: Date,
  ): Promise<ScanResult> {
    if (stalledBy(createdAt)) return this.finish(guard, row, 'stalled');
    await this.prisma.orgLogo.updateMany({ where: guard, data: { nextScanAt: new Date(Date.now() + retryDelayMs(attempts)) } });
    return 'retry';
  }

  private async finish(
    guard: { id: string; scanStatus: string; storageRef: string },
    row: { accountType: string; accountId: string; uploadedBy: string },
    status: 'clean' | 'infected' | 'failed' | 'stalled',
    proof: { sha256?: string; evidence?: ScanEvidence } = {},
  ): Promise<ScanResult> {
    const now = new Date();
    const { count } = await this.prisma.orgLogo.updateMany({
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
    if (count === 0) return 'gone';
    const kind = row.accountType === 'institution' ? 'institution' : 'organization';
    if (status === 'clean') {
      const page =
        kind === 'organization'
          ? await this.prisma.organization.findFirst({ where: { id: row.accountId, deletedAt: null }, select: { slug: true } })
          : await this.prisma.institution.findFirst({ where: { institutionId: row.accountId, deletedAt: null }, select: { slug: true } });
      if (page?.slug) await this.logos.writeLogoUrl({ kind, accountId: row.accountId }, `/api/pages/${kind}/${page.slug}/logo`);
      return status;
    }
    if (this.audit) {
      await this.audit.logAction({
        actorId: row.uploadedBy,
        actorType: 'system',
        action: status === 'infected' ? 'logo_infected' : 'logo_scan_failed',
        entityType: 'org_logo',
        entityId: row.accountId,
        newValue: {
          scanStatus: status,
          kind,
          ...(status === 'infected'
            ? { sha256: proof.sha256 ?? null, detection: proof.evidence?.detection ?? null, engine: proof.evidence?.engine ?? null }
            : {}),
        },
      });
    }
    return status;
  }
}

/** Runs the logo scan every 2 seconds and the purge (30 days; infected 60) every 6 hours. Worker role only. */
@Injectable()
export class LogoScanWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(LogoScanWorker.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private scanning = false;

  constructor(private readonly scans: LogoScanService) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
    if (process.env.NODE_ENV === 'test' || process.env.LOGO_SCAN_WORKER === 'off') return;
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
    const run = () => void job().catch((error: unknown) => this.logger.warn(`logo.scan.job.failed ${error instanceof Error ? error.message : 'unknown'}`));
    const timer = setInterval(run, ms);
    timer.unref();
    this.timers.push(timer);
  }
}
