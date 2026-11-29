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

import { CurrentSession, Public } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { ApplyWithDetailsDto } from './dto/apply-with-details.dto';
import { CommentsPageQueryDto } from './dto/comments-page-query.dto';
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
 *   GET /api/feed/:postId/attachments/:attachmentId/image?width=480|960
 *                                                         a cached small WebP for cards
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
  counts(@CurrentSession() session: SessionPrincipal) {
    // Counted with the reader's own visibility (institution-only posts included only where they may read them).
    return this.feed.counts(session.userId);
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

  /**
   * Apply to a job or internship opening. The post's author hears that
   * someone is interested; the applicant is told their request went through.
   * Asking twice answers that the request is in - it never sends a second
   * notification.
   */
  @Post(':postId/apply')
  @HttpCode(200)
  apply(@CurrentSession() session: SessionPrincipal, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.engagement.applyToPost(session.userId, postId);
  }

  /**
   * The Apply tab of a job or internship opening: the applicant's details are
   * saved with the application and sent straight to the post author. One
   * application per person per post; a second submit sends no second notice.
   */
  @Post(':postId/apply-with-details')
  @HttpCode(200)
  applyWithDetails(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() details: ApplyWithDetailsDto,
  ) {
    return this.engagement.applyWithDetails(session.userId, postId, details);
  }

  /** Top-level comments, oldest first, keyset-paged; each carries its replyCount. */
  @Get(':postId/comments')
  comments(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Query() query: CommentsPageQueryDto,
  ) {
    return this.engagement.comments(session.userId, postId, query.cursor, query.limit);
  }

  /** Replies under one top-level comment, oldest first, keyset-paged. */
  @Get(':postId/comments/:commentId/replies')
  replies(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Query() query: CommentsPageQueryDto,
  ) {
    return this.engagement.replies(session.userId, postId, commentId, query.cursor, query.limit);
  }

  /** Reply to a comment or to a reply (stored under the same top-level comment). */
  @Post(':postId/comments/:commentId/replies')
  addReply(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body() body: { body?: string },
  ) {
    return this.engagement.addReply(session.userId, postId, commentId, typeof body?.body === 'string' ? body.body : '');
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

  /** Public preview image for a post (no NDA required). Serves only the designated preview attachment. */
  @Public()
  @Get(':postId/public-preview')
  async publicPreview(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Query('width') width: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.feed.publicPreviewImage(postId, Number(width));
    if (!file) throw new NotFoundException('No public preview available.');
    response.set({
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      // Dynamically changeable preview: no-store so removal/replacement takes effect immediately.
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(file.content, {
      type: file.contentType,
      length: file.sizeBytes,
    });
  }

  /** Small WebP for the post card's inline pictures: 480 or 960 px, cached for an hour. */
  @Get(':postId/attachments/:attachmentId/image')
  async displayAttachmentImage(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Query('width') width: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.feed.displayAttachmentImage(
      session.userId,
      postId,
      attachmentId,
      Number(width),
    );
    // NDA-gated posts: no-store so revoked access takes effect immediately.
    // Public posts: keep the 1-hour cache.
    const gated = await this.feed.isPostNdaGated(postId);
    response.set({
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': gated ? 'private, no-store' : 'private, max-age=3600',
    });
    return new StreamableFile(file.content, {
      type: file.contentType,
      length: file.sizeBytes,
    });
  }
}
