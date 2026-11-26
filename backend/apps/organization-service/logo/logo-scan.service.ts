import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';

import { AuditService } from '../../../libs/audit/audit.service';
import { runsBackgroundWork } from '../../../libs/common/app-role';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { MALWARE_SCANNER, type MalwareScanner, type ScanVerdict } from '../../../libs/storage/malware-scanner';
import type { ObjectStorage } from '../../../libs/storage/object-storage';
import {
  claimDueScans,
  PURGE_INTERVAL_MS,
  retryDelayMs,
  SCAN_INTERVAL_MS,
  scannedCutoff,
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

  /** Deletes infected, failed and stalled logos (row and file) 30 days after the scan. */
  async purgeExpired(now: Date = new Date()): Promise<number> {
    const statuses = ['infected', 'failed', 'stalled'];
    const rows = await this.prisma.orgLogo.findMany({
      where: { scanStatus: { in: statuses }, scannedAt: { lt: scannedCutoff(now) } },
      select: { id: true, storageRef: true },
      take: 500,
    });
    for (const row of rows) {
      for (const area of ['quarantine', 'infected'] as const) {
        await this.storage.remove(area, row.storageRef).catch(() => undefined);
      }
    }
    if (rows.length === 0) return 0;
    const { count } = await this.prisma.orgLogo.deleteMany({
      where: { id: { in: rows.map((r) => r.id) }, scanStatus: { in: statuses } },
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

    let verdict: ScanVerdict;
    try {
      verdict = await this.scanner.scan(await this.storage.read('quarantine', row.storageRef));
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
      return this.finish(guard, row, 'clean');
    }
    if (verdict === 'infected') {
      this.logger.warn(`logo.scan.infected id=${id}`);
      await this.storage.move(row.storageRef, 'quarantine', 'infected').catch(async () => {
        await this.storage.remove('quarantine', row.storageRef).catch(() => undefined);
      });
      return this.finish(guard, row, 'infected');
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
  ): Promise<ScanResult> {
    const { count } = await this.prisma.orgLogo.updateMany({ where: guard, data: { scanStatus: status, scannedAt: new Date() } });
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
        newValue: { scanStatus: status, kind },
      });
    }
    return status;
  }
}

/** Runs the logo scan every 2 seconds and the 30-day purge every 6 hours. Worker role only. */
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
