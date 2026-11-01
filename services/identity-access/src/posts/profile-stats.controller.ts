import { Controller, Get } from '@nestjs/common';

import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { EngagementService } from './engagement.service';

/**
 * The signed-in person's own numbers for the home screen's profile card:
 *
 *   GET /api/me/post-stats  ->  { posts, likes, reshares }
 *
 * It is the caller's own figures only; there is no way to ask for another
 * person's. It lives apart from /api/posts so it can never be read as a post id.
 */
@Controller('api/me')
export class ProfileStatsController {
  constructor(private readonly engagement: EngagementService) {}

  @Get('post-stats')
  stats(@CurrentSession() session: SessionPrincipal) {
    return this.engagement.profileStats(session.userId);
  }
}
