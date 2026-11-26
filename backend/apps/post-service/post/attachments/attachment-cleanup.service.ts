import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';

import type Redis from 'ioredis';

import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { OBJECT_STORAGE, type ObjectStorage, type StorageArea } from '../../../../libs/storage/object-storage';
import { STORAGE_CONFIG, type StorageConfig } from '../../../../libs/storage/storage.module';
import { runsBackgroundWork } from '../../../../libs/common/app-role';
import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { backupActive } from '../../../../libs/storage/quarantine';

/** A request that has been writing for an hour is not coming back. */
export const INCOMING_MAX_AGE_MS = 60 * 60 * 1000;
/**
 * An upload writes its record within the same request, so an object with no
 * record after a day was left by a crash or a failed compensation.
 */
export const ORPHAN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

/**
 * The advisory lock `prisma migrate deploy` (and dev/reset) holds for the whole
 * run. A single bigint key shows in pg_locks as classid 0, objid = key,
 * objsubid 1.
 */
export const PRISMA_MIGRATE_LOCK_KEY = 72707369;

/**
 * Mass-deletion guard: when more than this share of the old objects look
 * unreferenced, and there are more than ORPHAN_GUARD_MIN_CANDIDATES of them,
 * the database is far more likely to be wrong (reset, restored, pointed at
 * the wrong storage, mid-migration) than the files. Nothing is deleted.
 */
export const ORPHAN_GUARD_SHARE = 0.5;
export const ORPHAN_GUARD_MIN_CANDIDATES = 20;

export type OrphanSkipReason =
  | 'disabled'
  | 'migration-in-flight'
  | 'migration-check-failed'
  | 'mass-deletion-guard'
  | 'backup-in-progress';

/**
 * Every area, infected included: an infected file keeps its row (status
 * 'infected') for 60 days and is then deleted with it (AttachmentScanService);
 * once no row references it - that purge, or account deletion removing the
 * person's rows - the sweep removes the file.
 */
const SWEPT_AREAS: StorageArea[] = ['quarantine', 'clean', 'infected'];

export interface SweepResult {
  incomingRemoved: number;
  orphansRemoved: number;
  /** Set when the orphan pass did not delete anything on purpose. */
  orphanPassSkipped?: OrphanSkipReason;
}

/**
 * Abandoned-upload cleanup, without a queue or scheduler dependency: one sweep
 * when the app starts and then hourly (the timer never keeps the process
 * alive). It deletes
 *   - temporary upload files older than INCOMING_MAX_AGE_MS, and
 *   - stored objects older than ORPHAN_MAX_AGE_MS that NO post_attachments
 *     row references - a file used by any record is never deleted.
 *
 * Migration-safe: the orphan pass trusts post_attachments, so it does not run
 * while that table may be incomplete. It is skipped (and nothing is deleted)
 *   - while a Prisma migration holds its advisory lock,
 *   - while _prisma_migrations has a started-but-unfinished (or failed) row,
 *   - when that check itself fails (fail closed),
 *   - when most old objects look unreferenced (mass-deletion guard), and
 *   - when ATTACHMENT_ORPHAN_SWEEP=off.
 * The migration check runs again just before the first deletion. The
 * temporary-upload pass is unaffected: it never consults the database.
 */
@Injectable()
export class AttachmentCleanupService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AttachmentCleanupService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(STORAGE_CONFIG) private readonly config: StorageConfig,
    @Optional() private readonly settings?: ConfigService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
    void this.sweepSafely();
    this.timer = setInterval(() => void this.sweepSafely(), SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(now = Date.now()): Promise<SweepResult> {
    const incomingRemoved = await this.sweepIncoming(now);
    const orphans = await this.sweepOrphans(now);
    return {
      incomingRemoved,
      orphansRemoved: orphans.removed,
      ...(orphans.skipped ? { orphanPassSkipped: orphans.skipped } : {}),
    };
  }

  /**
   * Why the orphan pass must not run right now, or null when it may. Any
   * error answers "check failed": deleting files is the one thing this
   * service must never do on a guess.
   */
  async orphanPassBlocker(): Promise<OrphanSkipReason | null> {
    if ((this.settings?.get<string>('ATTACHMENT_ORPHAN_SWEEP') ?? '').toLowerCase() === 'off') return 'disabled';
    // Backup boundary (libs/storage/quarantine.ts): no file deletion while a backup runs.
    if (await backupActive(this.redis)) return 'backup-in-progress';
    try {
      const locked = await this.prisma.$queryRaw<unknown[]>`
        SELECT 1 FROM pg_locks
         WHERE locktype = 'advisory' AND classid = 0
           AND objid = ${PRISMA_MIGRATE_LOCK_KEY} AND objsubid = 1
         LIMIT 1`;
      if (locked.length > 0) return 'migration-in-flight';
      const unfinished = await this.prisma.$queryRaw<unknown[]>`
        SELECT 1 FROM _prisma_migrations
         WHERE finished_at IS NULL AND rolled_back_at IS NULL
         LIMIT 1`;
      if (unfinished.length > 0) return 'migration-in-flight';
      return null;
    } catch (error) {
      this.logger.warn(`Orphan sweep skipped: migration check failed (${(error as Error).message.slice(0, 80)})`);
      return 'migration-check-failed';
    }
  }

  private async sweepSafely(): Promise<void> {
    try {
      const { incomingRemoved, orphansRemoved, orphanPassSkipped } = await this.sweep();
      if (orphanPassSkipped && orphanPassSkipped !== 'disabled') {
        this.logger.warn(`Orphan sweep skipped: ${orphanPassSkipped}`);
      }
      if (incomingRemoved || orphansRemoved) {
        this.logger.log(
          `Removed ${incomingRemoved} abandoned upload(s) and ${orphansRemoved} unreferenced object(s)`,
        );
      }
    } catch (error) {
      this.logger.error(`Attachment cleanup failed: ${(error as Error).message}`);
    }
  }

  private async sweepIncoming(now: number): Promise<number> {
    let names: string[];
    try {
      names = await readdir(this.config.incomingDir);
    } catch {
      return 0; // no uploads yet
    }

    let removed = 0;
    for (const name of names) {
      const filePath = path.join(this.config.incomingDir, name);
      try {
        const info = await stat(filePath);
        if (info.isFile() && now - info.mtimeMs > INCOMING_MAX_AGE_MS) {
          await rm(filePath, { force: true });
          removed++;
        }
      } catch {
        // Removed by its request meanwhile.
      }
    }
    return removed;
  }

  private async sweepOrphans(now: number): Promise<{ removed: number; skipped?: OrphanSkipReason }> {
    const before = await this.orphanPassBlocker();
    if (before) return { removed: 0, skipped: before };

    // Phase 1: find candidates without deleting anything.
    const candidates: Array<{ area: StorageArea; key: string }> = [];
    let oldObjects = 0;
    for (const area of SWEPT_AREAS) {
      for (const object of await this.storage.list(area)) {
        if (now - object.modifiedAt.getTime() <= ORPHAN_MAX_AGE_MS) continue;
        oldObjects++;
        const referenced = await this.prisma.postAttachment.findFirst({
          where: { storageRef: object.key },
          select: { id: true },
        });
        if (!referenced) candidates.push({ area, key: object.key });
      }
    }
    if (candidates.length === 0) return { removed: 0 };

    if (candidates.length > ORPHAN_GUARD_MIN_CANDIDATES && candidates.length > oldObjects * ORPHAN_GUARD_SHARE) {
      this.logger.error(
        `Orphan sweep refused: ${candidates.length} of ${oldObjects} stored objects have no attachment row. ` +
          'Check the database and storage point at the same environment before removing anything by hand.',
      );
      return { removed: 0, skipped: 'mass-deletion-guard' };
    }

    // Phase 2: a migration may have started while we were listing.
    const after = await this.orphanPassBlocker();
    if (after) return { removed: 0, skipped: after };

    let removed = 0;
    for (const { area, key } of candidates) {
      // Re-check each one: an upload or a restore may have recorded it meanwhile.
      const referenced = await this.prisma.postAttachment.findFirst({
        where: { storageRef: key },
        select: { id: true },
      });
      if (referenced) continue;
      await this.storage.remove(area, key);
      removed++;
    }
    return { removed };
  }
}
