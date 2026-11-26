import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { PageQueryDto } from './dto/page-query.dto';
import { OrgFollowService } from './org-follow.service';

/**
 * Following organisations: `POST|DELETE /api/orgs/:orgId/follow`, `GET /api/orgs/following`,
 * and from a post card `GET|POST|DELETE /api/orgs/by-post/:postId/follow` (the
 * organisation is looked up from the post on the server, so the feed never
 * carries its id).
 */
@Controller('api/orgs')
export class OrgFollowController {
  constructor(private readonly follows: OrgFollowService) {}

  // Declared first so "following" is never read as an :orgId.
  @Get('following')
  following(@CurrentSession() session: SessionPrincipal, @Query() query: PageQueryDto) {
    return this.follows.following(session.userId, query.cursor, query.limit);
  }

  @Get('by-post/:postId/follow')
  isFollowingByPost(@CurrentSession() session: SessionPrincipal, @Param('postId', new ParseUUIDPipe()) postId: string) {
    return this.follows.isFollowingByPost(session.userId, postId);
  }

  @Post('by-post/:postId/follow')
  @HttpCode(200)
  followByPost(@CurrentSession() session: SessionPrincipal, @Param('postId', new ParseUUIDPipe()) postId: string) {
    return this.follows.followByPost(session.userId, postId);
  }

  @Delete('by-post/:postId/follow')
  unfollowByPost(@CurrentSession() session: SessionPrincipal, @Param('postId', new ParseUUIDPipe()) postId: string) {
    return this.follows.unfollowByPost(session.userId, postId);
  }

  @Get(':orgId/follow')
  isFollowing(@CurrentSession() session: SessionPrincipal, @Param('orgId', new ParseUUIDPipe()) orgId: string) {
    return this.follows.isFollowing(session.userId, orgId);
  }

  @Post(':orgId/follow')
  @HttpCode(200)
  follow(@CurrentSession() session: SessionPrincipal, @Param('orgId', new ParseUUIDPipe()) orgId: string) {
    return this.follows.follow(session.userId, orgId);
  }

  @Delete(':orgId/follow')
  unfollow(@CurrentSession() session: SessionPrincipal, @Param('orgId', new ParseUUIDPipe()) orgId: string) {
    return this.follows.unfollow(session.userId, orgId);
  }
}
