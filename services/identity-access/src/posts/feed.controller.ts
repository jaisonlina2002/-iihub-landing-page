import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';

import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { FeedQueryDto } from './dto/feed-query.dto';
import { FeedService } from './feed.service';

/**
 * M2-5-PST-09: the feed everyone signed in can read - published posts of
 * everyone, drafts of nobody. The visibility rule is one function in the
 * service, so a product decision on privacy changes it in one place.
 *
 *   GET /api/feed?limit&offset&domain&type            the page
 *   GET /api/feed/:postId                             one published post (+ attachment metadata)
 *   GET /api/feed/:postId/attachments/:attachmentId/file  the file, clean scans only
 */
@Controller('api/feed')
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get()
  page(@CurrentSession() _session: SessionPrincipal, @Query() query: FeedQueryDto) {
    return this.feed.page(query);
  }

  @Get(':postId')
  detail(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
  ) {
    return this.feed.detail(session.userId, postId);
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
