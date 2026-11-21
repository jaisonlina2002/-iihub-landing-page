import { randomUUID } from 'node:crypto';

import { Inject, Injectable, Logger, OnApplicationBootstrap, Optional } from '@nestjs/common';

import { MEDIA_STORE } from '../../../media-service/media-store/media-assets.service';
import type { MediaStore } from '../../../media-service/media-store/media-store';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { resumePath } from './resume-files';
import { runsBackgroundWork } from '../../../../libs/common/app-role';

export const RESUME_BACKFILL_BATCH = 20;

/**
 * Moves resumes uploaded before the media store out of the database: writes
 * each one to documents/resumes/ and then clears its `content`, a few at a
 * time, once at startup. Safe on several instances at once (the update only
 * applies to a row still holding its bytes) and safe to run again. Off under
 * test and without a media store.
 */
@Injectable()
export class ResumeFileBackfillService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ResumeFileBackfillService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(MEDIA_STORE) private readonly store?: MediaStore,
  ) {}

  onApplicationBootstrap(): void {
    // Background work runs only in the worker role (the async container), never in the http copies.
    if (!runsBackgroundWork()) return;
    if (process.env.NODE_ENV === 'test' || !this.store) return;
    void this.run().catch((error: unknown) =>
      this.logger.warn(`resume.backfill.failed ${error instanceof Error ? error.message.slice(0, 120) : 'unknown'}`),
    );
  }

  /** Returns how many resumes were moved. */
  async run(): Promise<number> {
    if (!this.store) return 0;
    let moved = 0;
    for (;;) {
      const rows = await this.prisma.userResume.findMany({
        where: { storageRef: null, content: { not: null } },
        select: { userId: true, content: true },
        take: RESUME_BACKFILL_BATCH,
      });
      if (!rows.length) break;
      for (const row of rows) {
        if (!row.content) continue;
        const ref = randomUUID();
        await this.store.put(resumePath(ref), Buffer.from(row.content));
        const updated = await this.prisma.userResume.updateMany({
          where: { userId: row.userId, storageRef: null },
          data: { storageRef: ref, content: null },
        });
        if (updated.count === 0) await this.store.remove(resumePath(ref)).catch(() => undefined);
        else moved += 1;
      }
    }
    if (moved) this.logger.log(`resume.backfill.moved count=${moved}`);
    return moved;
  }
}
