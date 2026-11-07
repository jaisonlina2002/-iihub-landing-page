import { Injectable, Logger } from '@nestjs/common';

import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

/** Followers read per round. */
export const FOLLOWER_PAGE = 1000;
/**
 * One post notifies at most this many followers directly. A page with more than
 * this needs the queued fan-out (or a feed-only treatment) planned for 10M users;
 * until then the cap keeps one publish from flooding the database, and it is logged.
 */
export const MAX_FOLLOWERS_PER_POST = 5000;

/**
 * Tells the people who follow an organisation when it publishes a post
 * (Sprint 6 event 5). Paged by follower id, capped, and fire-and-forget: a
 * failure is logged and never undoes the publish. Each follower gets one
 * notification per post, however often this runs.
 */
@Injectable()
export class OrgPostFanoutService {
  private readonly logger = new Logger(OrgPostFanoutService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  onPublished(postId: string): void {
    void this.run(postId).catch((error: unknown) =>
      this.logger.warn(`org.fanout.failed post=${postId} ${error instanceof Error ? error.message : 'unknown'}`),
    );
  }

  /** Returns how many notifications were written (for tests and logs). */
  async run(postId: string): Promise<number> {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null, accountType: 'organization' },
      select: { id: true, authorId: true, accountId: true, title: true },
    });
    if (!post) return 0;

    const org = await this.prisma.organization.findFirst({
      where: { id: post.accountId, deletedAt: null, status: 'approved' },
      select: { legalName: true },
    });
    if (!org) return 0;

    let written = 0;
    let after = '00000000-0000-0000-0000-000000000000';
    while (written < MAX_FOLLOWERS_PER_POST) {
      const followers = await this.prisma.orgFollow.findMany({
        where: { orgId: post.accountId, id: { gt: after } },
        select: { id: true, userId: true },
        orderBy: { id: 'asc' },
        take: FOLLOWER_PAGE,
      });
      if (followers.length === 0) break;
      after = followers[followers.length - 1]!.id;

      for (const follower of followers) {
        if (written >= MAX_FOLLOWERS_PER_POST) break;
        if (follower.userId === post.authorId) continue; // the page's own admin
        try {
          const made = await this.notifications.write({
            userId: follower.userId,
            type: NotificationType.POST_PUBLISHED,
            // It is the organisation speaking, not the admin who typed it.
            title: `${org.legalName} shared a new post`,
            body: post.title ?? undefined,
            entityType: 'post',
            entityId: post.id,
            eventId: this.notifications.eventIdFor('post_published', post.id, follower.userId),
          });
          if (made) written += 1;
        } catch (error) {
          this.logger.warn(`org.fanout.write.failed ${error instanceof Error ? error.message : 'unknown'}`);
        }
      }
      if (followers.length < FOLLOWER_PAGE) break;
    }
    if (written >= MAX_FOLLOWERS_PER_POST) this.logger.warn(`org.fanout.capped post=${postId} cap=${MAX_FOLLOWERS_PER_POST}`);
    return written;
  }
}
