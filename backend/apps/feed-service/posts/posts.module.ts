import { Module } from '@nestjs/common';

import { AuthModule } from '../../identity-service/auth/auth.module';
import { PostModule } from '../../post-service/post/post.module';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { EngagementService } from './engagement.service';
import { FeedController } from './feed.controller';
import { FeedService } from './feed.service';
import { PostsController } from './posts.controller';
import { ActivityService } from './activity.service';
import { ProfileStatsController } from './profile-stats.controller';
import { PostsService } from './posts.service';

/**
 * M2-5-PST-02: the post catalog and the credit check. M2-5-PST-09 adds the
 * feed (published posts of everyone, drafts of nobody).
 *
 * AuthModule is imported for RbacService, whose membership lookups say which
 * organisation or institution a signed-in account administers - the same rows
 * the guards read, so there is one definition of that rule. PostModule is
 * imported for PostAttachmentsService, whose scan gate decides when a feed
 * reader may receive a file. PrismaService is global and needs no import.
 */
@Module({
  imports: [AuthModule, PostModule, NotificationsModule],
  controllers: [PostsController, FeedController, ProfileStatsController],
  providers: [PostsService, FeedService, EngagementService, ActivityService],
  exports: [PostsService, FeedService],
})
export class PostsModule {}
