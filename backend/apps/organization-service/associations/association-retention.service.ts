import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { runsBackgroundWork } from '../../../libs/common/app-role';

/** Closed associations (rejected, withdrawn) are kept this long as history. */
export const ASSOCIATION_HISTORY_DAYS = 365;
/** Rows deleted per statement, so a sweep never holds a long lock. */
export const ASSOCIATION_SWEEP_BATCH = 1000;
const SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * Enforces the retention rule for institution associations (privacy baseline
 * rule 8): open rows live while the relationship lasts; a closed row is
 * deleted ASSOCIATION_HISTORY_DAYS after it closed. Same shape as the
 * notification and device sweeps: at start-up and every six hours, in bounded
 * batches, served by the partial index on ended_at.
 */
@Injectable()
export class AssociationRetentionService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AssociationRetentionService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    // Only the worker (async) container runs it, never each http copy.
    if (!runsBackgroundWork()) return;
    void this.sweepSafely();
    this.timer = setInterval(() => void this.sweepSafely(), SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Deletes closed rows past the history window. Returns how many. */
  async sweep(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - ASSOCIATION_HISTORY_DAYS * 24 * 60 * 60 * 1000);
    let total = 0;
    for (;;) {
      const removed = await this.prisma.$executeRaw(Prisma.sql`
        DELETE FROM institution_associations
         WHERE id IN (
           SELECT id FROM institution_associations
            WHERE status IN ('rejected', 'withdrawn') AND ended_at < ${cutoff}
            LIMIT ${ASSOCIATION_SWEEP_BATCH})`);
      total += removed;
      if (removed < ASSOCIATION_SWEEP_BATCH) return total;
    }
  }

  private async sweepSafely(): Promise<void> {
    try {
      const removed = await this.sweep();
      if (removed > 0) this.logger.log(`association.retention removed=${removed}`);
    } catch (error) {
      this.logger.warn(`association.retention.failed ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }
}
