import { Injectable, Logger } from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { NotificationType } from '../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';

/** Followers read per round. */
export const FOLLOWER_PAGE = 1000;
/** Legacy hard cap (kept for compatibility). The real ceiling is configurable via ORG_FANOUT_MAX_PER_POST. */
export const MAX_FOLLOWERS_PER_POST = 5000;
export function fanoutCeiling(): number {
  const n = Number(process.env.ORG_FANOUT_MAX_PER_POST);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : MAX_FOLLOWERS_PER_POST;
}
/** Followers processed per claimed job run before releasing (chunked/resumable). */
export const FANOUT_CHUNK = 2000;
export const FANOUT_JOB_BATCH = 10;
export const FANOUT_LEASE_MINUTES = 5;
export const FANOUT_MAX_ATTEMPTS = 5;

/**
 * Tells the people who follow an organisation when it publishes a post
 * (Sprint 6 event 5, B.1 hardened).
 *
 * Durable: the publish transaction enqueues an org_fanout_job; this service
 * drains jobs with a lease + retry (SKIP LOCKED), so a restart cannot lose a
 * post and workers never process the same job twice at once.
 * Chunked/resumable: progress is the last follower cursor + written count,
 * persisted on the job, so large orgs are processed across runs without
 * blocking a request.
 * Idempotent per (follower, post): each write uses a fixed event id.
 * Ceiling: configurable (ORG_FANOUT_MAX_PER_POST) and logged when hit.
 */
@Injectable()
export class OrgPostFanoutService {
  private readonly logger = new Logger(OrgPostFanoutService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) { }

  onPublished(postId: string): void {
    void this.processOne(postId).catch((error: unknown) =>
      this.logger.warn(`org.fanout.failed post=${postId} ${error instanceof Error ? error.message : 'unknown'}`),
    );
  }

  /** Claims and runs due jobs. Returns how many jobs were advanced/finished. */
  async drain(limit = FANOUT_JOB_BATCH): Promise<number> {
    const claimed = await this.prisma.$queryRaw<{ post_id: string; attempts: number }[]>(Prisma.sql`
      UPDATE org_fanout_jobs
         SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => ${FANOUT_LEASE_MINUTES})
       WHERE post_id IN (
         SELECT post_id FROM org_fanout_jobs
          WHERE status = 'pending' AND next_attempt_at <= now()
          ORDER BY next_attempt_at LIMIT ${limit}
          FOR UPDATE SKIP LOCKED)
      RETURNING post_id, attempts`);
    for (const job of claimed) await this.finish(job.post_id, job.attempts);
    return claimed.length;
  }

  /** Deletes finished jobs after a week, in small batches. */
  async purge(now: Date = new Date()): Promise<number> {
    const { count } = await this.prisma.orgFanoutJob.deleteMany({
      where: { status: { in: ['done', 'failed'] }, createdAt: { lt: new Date(now.getTime() - 7 * 86_400_000) } },
    });
    return count;
  }

  /** Claims and runs one job by id (used by the fast path and tests). */
  async processOne(postId: string): Promise<void> {
    const claimed = await this.prisma.$queryRaw<{ post_id: string; attempts: number }[]>(Prisma.sql`
      UPDATE org_fanout_jobs
         SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => ${FANOUT_LEASE_MINUTES})
       WHERE post_id = ${postId}::uuid AND status = 'pending' AND next_attempt_at <= now()
      RETURNING post_id, attempts`);
    for (const job of claimed) await this.finish(job.post_id, job.attempts);
  }

  private async finish(postId: string, attempts: number): Promise<void> {
    try {
      await this.advance(postId);
    } catch (error) {
      this.logger.warn(`org.fanout.failed post=${postId} attempt=${attempts} ${error instanceof Error ? error.message : 'unknown'}`);
      if (attempts >= FANOUT_MAX_ATTEMPTS) {
        await this.prisma.orgFanoutJob.updateMany({ where: { postId }, data: { status: 'failed' } });
      }
    }
  }

  /**
   * Backward-compatible entry point (used by tests and callers). Ensures a job
   * exists for a published org post and drains it to completion, returning the
   * number of notifications written.
   */
  async run(postId: string): Promise<number> {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null, accountType: 'organization' },
      select: { id: true, authorId: true, accountId: true },
    });
    if (!post) return 0;
    await this.prisma.orgFanoutJob.upsert({
      where: { postId },
      create: { postId, orgId: post.accountId, authorId: post.authorId },
      update: {},
    });
    // Drain this job to completion (test/compat path).
    for (let i = 0; i < 500; i += 1) {
      const job = await this.prisma.orgFanoutJob.findUnique({ where: { postId } });
      if (!job || job.status !== 'pending') return job?.written ?? 0;
      await this.prisma.orgFanoutJob.update({ where: { postId }, data: { attempts: { increment: 1 }, nextAttemptAt: new Date() } });
      await this.advance(postId);
    }
    return (await this.prisma.orgFanoutJob.findUnique({ where: { postId } }))?.written ?? 0;
  }

  /** Processes one chunk and persists progress; marks done when exhausted or at ceiling. */
  private async advance(postId: string): Promise<void> {
    const job = await this.prisma.orgFanoutJob.findUnique({ where: { postId } });
    if (!job || job.status !== 'pending') return;

    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null, accountType: 'organization' },
      select: { id: true, authorId: true, accountId: true, title: true },
    });
    if (!post) {
      await this.prisma.orgFanoutJob.update({ where: { postId }, data: { status: 'done' } });
      return;
    }
    const org = await this.prisma.organization.findFirst({
      where: { id: post.accountId, deletedAt: null, status: 'approved' },
      select: { legalName: true },
    });
    if (!org) {
      await this.prisma.orgFanoutJob.update({ where: { postId }, data: { status: 'done' } });
      return;
    }

    const ceiling = job.ceiling > 0 ? job.ceiling : fanoutCeiling();
    let cursor = job.cursor;
    let written = job.written;
    let remaining = Math.max(0, Math.min(FANOUT_CHUNK, ceiling - written));

    while (remaining > 0) {
      const take = Math.min(FOLLOWER_PAGE, remaining);
      const followers = await this.prisma.orgFollow.findMany({
        where: { orgId: post.accountId, id: { gt: cursor } },
        select: { id: true, userId: true },
        orderBy: { id: 'asc' },
        take,
      });
      if (followers.length === 0) {
        await this.prisma.orgFanoutJob.update({ where: { postId }, data: { cursor, written, status: 'done' } });
        return;
      }
      const nextCursor = followers[followers.length - 1]!.id;
      const batch = followers
        .filter((f) => f.userId !== post.authorId)
        .slice(0, remaining)
        .map((f) => ({
          userId: f.userId,
          type: NotificationType.POST_PUBLISHED,
          title: `${org.legalName} shared a new post`,
          body: post.title ?? undefined,
          entityType: 'post',
          entityId: post.id,
          eventId: this.notifications.eventIdFor('post_published', post.id, f.userId),
        }));

      if (batch.length > 0) {
        const count = await this.notifications.writeMany(batch);
        written += count;
      }
      cursor = nextCursor;
      await this.prisma.orgFanoutJob.update({ where: { postId }, data: { cursor, written } });

      remaining = Math.max(0, Math.min(FANOUT_CHUNK - (written - job.written), ceiling - written));
      if (followers.length < take) break;
    }

    if (written >= ceiling) {
      this.logger.warn(`org.fanout.capped post=${postId} cap=${ceiling} written=${written}`);
      await this.prisma.orgFanoutJob.update({ where: { postId }, data: { cursor, written, ceiling, status: 'done' } });
      return;
    }
    // More may remain; persist progress and release for the next run.
    const more = await this.prisma.orgFollow.findFirst({
      where: { orgId: post.accountId, id: { gt: cursor } },
      select: { id: true },
    });
    if (!more) {
      await this.prisma.orgFanoutJob.update({ where: { postId }, data: { cursor, written, status: 'done' } });
    } else {
      await this.prisma.orgFanoutJob.update({
        where: { postId },
        data: { cursor, written, status: 'pending', nextAttemptAt: new Date() },
      });
    }
  }
}
