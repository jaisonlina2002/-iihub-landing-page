import {
  NotFoundException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';

import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { FeedQueryDto } from './dto/feed-query.dto';
import { PagePostsQueryDto } from './dto/page-posts-query.dto';
import { EngagementService } from './engagement.service';
import { FEED_ERRORS, FeedService } from './feed.service';

/**
 * M2-5-PST-09: the feed everyone signed in can read - published posts of
 * everyone, drafts of nobody. The visibility rule is one function in the
 * service, so a product decision on privacy changes it in one place.
 *
 *   GET /api/feed?limit&offset&domain&type            the page
 *   GET /api/feed?account=mine&limit&cursor           one account's own posts
 *   GET /api/feed/:postId                             one published post (+ attachment metadata)
 *   GET /api/feed/:postId/attachments/:attachmentId/file  the file, clean scans only
 */
@Controller('api/feed')
export class FeedController {
  constructor(
    private readonly feed: FeedService,
    private readonly engagement: EngagementService,
  ) {}

  @Get()
  page(@CurrentSession() session: SessionPrincipal, @Query() query: FeedQueryDto) {
    return this.feed.page(session.userId, query);
  }

  /** One organisation's or institution's published posts (its page's Posts and Openings). */
  @Get('page/:kind/:slug')
  pagePosts(
    @CurrentSession() session: SessionPrincipal,
    @Param('kind') kind: string,
    @Param('slug') slug: string,
    @Query() query: PagePostsQueryDto,
  ) {
    if (kind !== 'organization' && kind !== 'institution') {
      throw new NotFoundException(FEED_ERRORS.PAGE_NOT_FOUND);
    }
    return this.feed.pagePosts(session.userId, kind, slug.slice(0, 120), {
      limit: query.limit,
      cursor: query.cursor,
      openings: query.openings === 'true',
    });
  }

  /** Published posts in total and per domain, for the filter pills' counts. */
  @Get('counts')
  counts() {
    return this.feed.counts();
  }

  @Get(':postId')
  detail(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
  ) {
    return this.feed.detail(session.userId, postId);
  }

  /** Like and unlike: idempotent, answers the fresh counts. */
  @Post(':postId/like')
  @HttpCode(200)
  like(@CurrentSession() session: SessionPrincipal, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.engagement.setLike(session.userId, postId, true).then((stats) => ({ stats }));
  }

  @Delete(':postId/like')
  unlike(@CurrentSession() session: SessionPrincipal, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.engagement.setLike(session.userId, postId, false).then((stats) => ({ stats }));
  }

  /** Reshare and undo: a reader's own mark on the post, counted for everyone. */
  @Post(':postId/reshare')
  @HttpCode(200)
  reshare(@CurrentSession() session: SessionPrincipal, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.engagement.setReshare(session.userId, postId, true).then((stats) => ({ stats }));
  }

  @Delete(':postId/reshare')
  unreshare(@CurrentSession() session: SessionPrincipal, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.engagement.setReshare(session.userId, postId, false).then((stats) => ({ stats }));
  }

  /** Top-level comments, oldest first, paged with `cursor` (each has its reply count). */
  @Get(':postId/comments')
  comments(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.engagement.comments(session.userId, postId, cursor || undefined, limit ? Number(limit) : undefined);
  }

  /** The replies in one conversation, oldest first, paged with `cursor`. */
  @Get(':postId/comments/:commentId/replies')
  replies(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.engagement.replies(session.userId, postId, commentId, cursor || undefined, limit ? Number(limit) : undefined);
  }

  /** A top-level comment, or a reply when `parentId` names a comment on the same post. */
  @Post(':postId/comments')
  addComment(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() body: { body?: string; parentId?: string | null },
  ) {
    return this.engagement.addComment(
      session.userId,
      postId,
      typeof body?.body === 'string' ? body.body : '',
      typeof body?.parentId === 'string' && body.parentId ? body.parentId : null,
    );
  }

  @Delete(':postId/comments/:commentId')
  @HttpCode(204)
  async deleteComment(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ): Promise<void> {
    await this.engagement.deleteComment(session.userId, postId, commentId);
  }

  /** The file itself, only once its scan is clean - metadata first, see detail. */
  @Get(':postId/attachments/:attachmentId/file')
  async downloadAttachment(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.feed.downloadAttachment(session.userId, postId, attachmentId);
    response.set({
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(file.content, {
      type: file.contentType,
      length: file.sizeBytes,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    });
  }
}
