import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';

import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service';
import { OBJECT_STORAGE, type ObjectStorage, type StorageArea } from '../../storage/object-storage';
import { STORAGE_CONFIG, type StorageConfig } from '../../storage/storage.module';

/** A request that has been writing for an hour is not coming back. */
export const INCOMING_MAX_AGE_MS = 60 * 60 * 1000;
/**
 * An upload writes its record within the same request, so an object with no
 * record after a day was left by a crash or a failed compensation.
 */
export const ORPHAN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Infected objects are kept: AEMS 10.1 sends malware to quarantine storage,
 * and how long to retain it there is an open security decision.
 */
const SWEPT_AREAS: StorageArea[] = ['quarantine', 'clean'];

export interface SweepResult {
  incomingRemoved: number;
  orphansRemoved: number;
}

/**
 * Abandoned-upload cleanup, without a queue or scheduler dependency: one sweep
 * when the app starts and then hourly (the timer never keeps the process
 * alive). It deletes
 *   - temporary upload files older than INCOMING_MAX_AGE_MS, and
 *   - stored objects older than ORPHAN_MAX_AGE_MS that NO post_attachments
 *     row references - a file used by any record is never deleted.
 */
@Injectable()
export class AttachmentCleanupService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AttachmentCleanupService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(STORAGE_CONFIG) private readonly config: StorageConfig,
  ) {}

  onApplicationBootstrap(): void {
    void this.sweepSafely();
    this.timer = setInterval(() => void this.sweepSafely(), SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(now = Date.now()): Promise<SweepResult> {
    return {
      incomingRemoved: await this.sweepIncoming(now),
      orphansRemoved: await this.sweepOrphans(now),
    };
  }

  private async sweepSafely(): Promise<void> {
    try {
      const { incomingRemoved, orphansRemoved } = await this.sweep();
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

  private async sweepOrphans(now: number): Promise<number> {
    let removed = 0;
    for (const area of SWEPT_AREAS) {
      for (const object of await this.storage.list(area)) {
        if (now - object.modifiedAt.getTime() <= ORPHAN_MAX_AGE_MS) continue;
        const referenced = await this.prisma.postAttachment.findFirst({
          where: { storageRef: object.key },
          select: { id: true },
        });
        if (referenced) continue;
        await this.storage.remove(area, object.key);
        removed++;
      }
    }
    return removed;
  }
}
