import { Controller, Get, Query } from '@nestjs/common';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { ActivityQueryDto } from './dto/activity-query.dto';
import { ActivityService } from './activity.service';
import { EngagementService } from './engagement.service';

/**
 * The signed-in person's own numbers for the home screen's profile card:
 *
 *   GET /api/me/post-stats  ->  { posts, likes, reshares }
 *   GET /api/me/activity    ->  { items: [{ kind, postId, title, postType, at }] }  (?kind=published: only the posts they published)
 *
 * Both are the caller's own data only; there is no way to ask for another
 * person's, so nobody else's profile view can ever show them. They live apart
 * from /api/posts so they can never be read as a post id.
 */
@Controller('api/me')
export class ProfileStatsController {
  constructor(
    private readonly engagement: EngagementService,
    private readonly activity: ActivityService,
  ) {}

  @Get('post-stats')
  stats(@CurrentSession() session: SessionPrincipal) {
    return this.engagement.profileStats(session.userId);
  }

  /** The caller's own newest actions: posts published, liked, reshared, commented on. */
  @Get('activity')
  recentActivity(@CurrentSession() session: SessionPrincipal, @Query() query: ActivityQueryDto) {
    return query.kind === 'published'
      ? this.activity.published(session.userId, query.limit)
      : this.activity.recent(session.userId, query.limit);
  }
}
