import { Injectable, Logger } from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { NotificationType } from '../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';

/** Associations read per round. */
export const STUDENT_PAGE = 1000;
/** Associations handled per claimed run before the job is released (resumable). */
export const STUDENT_CHUNK = 5000;
export const STUDENT_JOB_BATCH = 10;
export const STUDENT_LEASE_MINUTES = 5;
export const STUDENT_MAX_ATTEMPTS = 5;
/** Finished jobs are kept this long, for support questions, then purged. */
export const STUDENT_JOB_KEEP_DAYS = 7;

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

/**
 * "Notify my students" (Institution Workspace step 4): tells an institution's
 * confirmed associations - all of them, or only the chosen relationship types -
 * that it published a post. The post itself stays public; only the
 * notification is targeted.
 *
 * Same design as the organisation follower fan-out (OrgPostFanoutService):
 *   - Durable: the publish transaction enqueues the job, so a restart loses
 *     nothing; nothing is sent inside the publish request (AGENTS.md rule 4).
 *   - Leased: a worker claims due jobs with SKIP LOCKED; several instances
 *     never run the same job at once. Failures retry, then mark 'failed'.
 *   - Chunked and resumable: the cursor (last association id) and the count
 *     are saved after each page.
 *   - Idempotent: one fixed event id per (post, person), so a retry or a
 *     second worker cannot notify twice.
 * Only 'active' associations are read, so pending, rejected and withdrawn
 * people never hear, and everyone reached is a consenting adult.
 */
@Injectable()
export class InstitutionPostFanoutService {
  private readonly logger = new Logger(InstitutionPostFanoutService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** The fast path after a publish; the worker is the safety net. */
  onPublished(postId: string): void {
    void this.processOne(postId).catch((error: unknown) =>
      this.logger.warn(`institution.fanout.failed post=${postId} ${error instanceof Error ? error.message : 'unknown'}`),
    );
  }

  /** Claims and runs due jobs. Returns how many were claimed. */
  async drain(limit = STUDENT_JOB_BATCH): Promise<number> {
    const claimed = await this.prisma.$queryRaw<{ post_id: string; attempts: number }[]>(Prisma.sql`
      UPDATE institution_fanout_jobs
         SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => ${STUDENT_LEASE_MINUTES})
       WHERE post_id IN (
         SELECT post_id FROM institution_fanout_jobs
          WHERE status = 'pending' AND next_attempt_at <= now()
          ORDER BY next_attempt_at LIMIT ${limit}
          FOR UPDATE SKIP LOCKED)
      RETURNING post_id, attempts`);
    for (const job of claimed) await this.finish(job.post_id, job.attempts);
    return claimed.length;
  }

  /** Claims and runs one job (the fast path, and tests). */
  async processOne(postId: string): Promise<void> {
    const claimed = await this.prisma.$queryRaw<{ post_id: string; attempts: number }[]>(Prisma.sql`
      UPDATE institution_fanout_jobs
         SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => ${STUDENT_LEASE_MINUTES})
       WHERE post_id = ${postId}::uuid AND status = 'pending' AND next_attempt_at <= now()
      RETURNING post_id, attempts`);
    for (const job of claimed) await this.finish(job.post_id, job.attempts);
  }

  /** Runs a job to the end (tests). Returns how many notifications it wrote. */
  async runToEnd(postId: string): Promise<number> {
    for (let i = 0; i < 1000; i += 1) {
      const job = await this.prisma.institutionFanoutJob.findUnique({ where: { postId } });
      if (!job || job.status !== 'pending') return job?.written ?? 0;
      await this.prisma.institutionFanoutJob.update({ where: { postId }, data: { nextAttemptAt: new Date() } });
      await this.processOne(postId);
    }
    return (await this.prisma.institutionFanoutJob.findUnique({ where: { postId } }))?.written ?? 0;
  }

  /** Deletes finished jobs older than STUDENT_JOB_KEEP_DAYS. */
  async purge(now: Date = new Date()): Promise<number> {
    const { count } = await this.prisma.institutionFanoutJob.deleteMany({
      where: {
        status: { in: ['done', 'failed'] },
        createdAt: { lt: new Date(now.getTime() - STUDENT_JOB_KEEP_DAYS * 86_400_000) },
      },
    });
    return count;
  }

  private async finish(postId: string, attempts: number): Promise<void> {
    try {
      await this.advance(postId);
    } catch (error) {
      this.logger.warn(
        `institution.fanout.failed post=${postId} attempt=${attempts} ${error instanceof Error ? error.message : 'unknown'}`,
      );
      if (attempts >= STUDENT_MAX_ATTEMPTS) {
        await this.prisma.institutionFanoutJob.updateMany({ where: { postId }, data: { status: 'failed' } });
      }
    }
  }

  private async done(postId: string, data: { cursor?: string; written?: number } = {}): Promise<void> {
    await this.prisma.institutionFanoutJob.update({ where: { postId }, data: { ...data, status: 'done' } });
  }

  /** One claimed run: up to STUDENT_CHUNK associations, progress saved per page. */
  private async advance(postId: string): Promise<void> {
    const job = await this.prisma.institutionFanoutJob.findUnique({ where: { postId } });
    if (!job || job.status !== 'pending') return;

    // A post deleted or unpublished since, or an institution no longer
    // approved, tells no one.
    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null, accountType: 'institution' },
      select: { id: true, title: true, postType: true, accountId: true },
    });
    const institution = post
      ? await this.prisma.institution.findFirst({
          where: { institutionId: post.accountId, status: 'approved', deletedAt: null },
          select: { name: true },
        })
      : null;
    if (!post || !institution) return this.done(postId);

    const types = job.types && job.types.length > 0 ? job.types : null;
    const title =
      post.postType === 'announcement'
        ? `${institution.name} posted an announcement`
        : `${institution.name} shared a new post`;

    let cursor = job.cursor || ZERO_UUID;
    let written = job.written;
    let handled = 0;

    while (handled < STUDENT_CHUNK) {
      const page = await this.prisma.institutionAssociation.findMany({
        where: {
          institutionId: job.institutionId,
          status: 'active',
          id: { gt: cursor },
          ...(types ? { relationshipType: { in: types } } : {}),
        },
        orderBy: { id: 'asc' },
        take: STUDENT_PAGE,
        select: { id: true, userId: true },
      });
      if (page.length === 0) return this.done(postId, { cursor, written });

      const batch = page
        .filter((row) => row.userId !== job.authorId)
        .map((row) => ({
          userId: row.userId,
          type: NotificationType.COLLEGE_ANNOUNCEMENT,
          title,
          body: post.title ?? undefined,
          entityType: 'post',
          entityId: post.id,
          // Who it was for, so the banner can say so (empty = every confirmed association).
          data: { audience: types ?? [] },
          eventId: this.notifications.eventIdFor('institution_post', post.id, row.userId),
        }));
      if (batch.length > 0) written += await this.notifications.writeMany(batch);

      cursor = page[page.length - 1].id;
      handled += page.length;
      await this.prisma.institutionFanoutJob.update({ where: { postId }, data: { cursor, written } });
      if (page.length < STUDENT_PAGE) return this.done(postId, { cursor, written });
    }

    // More may remain: release the lease so the next run continues at once.
    await this.prisma.institutionFanoutJob.update({
      where: { postId },
      data: { cursor, written, nextAttemptAt: new Date() },
    });
  }
}
