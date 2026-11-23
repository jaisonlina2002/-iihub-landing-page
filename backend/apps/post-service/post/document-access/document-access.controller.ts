import {
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import type { Readable } from 'node:stream';

import { CurrentSession } from '../../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../../identity-service/auth/session/session.types';
import { RateLimitService } from '../../../../libs/rate-limit/rate-limit.service';
import { AccessInboxQueryDto, DocumentDownloadQueryDto } from './document-access.dto';
import { type AccessDecision, DocumentAccessService } from './document-access.service';

/**
 * Document access control (Update 2). Every route needs a live session
 * (global SessionGuard); nothing here is public.
 *
 * Reader
 *   GET  /api/feed/:postId/attachments/:attachmentId/access           status
 *   POST /api/feed/:postId/attachments/:attachmentId/access-requests  ask
 *   POST /api/feed/:postId/attachments/:attachmentId/download-token   30-minute token
 *   GET  /api/documents/download?token=                                the file
 * Owner
 *   GET  /api/document-access/requests?status&limit&cursor
 *   POST /api/document-access/requests/:requestId/approve | reject | revoke
 */
@Controller()
export class DocumentAccessController {
  constructor(
    private readonly documents: DocumentAccessService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Get('api/feed/:postId/attachments/:attachmentId/access')
  status(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ) {
    return this.documents.status(session.userId, postId, attachmentId);
  }

  @Post('api/feed/:postId/attachments/:attachmentId/access-requests')
  @HttpCode(HttpStatus.OK)
  async request(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.limit(res, () => this.rateLimit.checkDocumentAccessRequest(session.userId));
    return this.documents.request(session.userId, postId, attachmentId, session.sessionId);
  }

  @Post('api/feed/:postId/attachments/:attachmentId/download-token')
  @HttpCode(HttpStatus.OK)
  token(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ) {
    return this.documents.issueToken(session.userId, postId, attachmentId);
  }

  @Get('api/documents/download')
  async download(
    @CurrentSession() session: SessionPrincipal,
    @Query() query: DocumentDownloadQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    await this.limit(res, () => this.rateLimit.checkDocumentDownload(session.userId));
    const file = await this.documents.download(session.userId, query.token, session.sessionId);
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      // The token is in the URL: never pass it on to another site.
      'Referrer-Policy': 'no-referrer',
    });
    const options = {
      type: file.contentType,
      length: file.sizeBytes,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    };
    // A watermarked PDF comes back as a Buffer, an untouched file as a stream.
    const content = file.content;
    if (Buffer.isBuffer(content)) {
      return new StreamableFile(content, options);
    }
    return new StreamableFile(content as Readable, options);
  }

  @Get('api/document-access/requests')
  inbox(@CurrentSession() session: SessionPrincipal, @Query() query: AccessInboxQueryDto) {
    return this.documents.inbox(session.userId, query);
  }

  @Post('api/document-access/requests/:requestId/approve')
  @HttpCode(HttpStatus.OK)
  approve(@CurrentSession() session: SessionPrincipal, @Param('requestId', ParseUUIDPipe) requestId: string) {
    return this.decide(session, requestId, 'approve');
  }

  @Post('api/document-access/requests/:requestId/reject')
  @HttpCode(HttpStatus.OK)
  reject(@CurrentSession() session: SessionPrincipal, @Param('requestId', ParseUUIDPipe) requestId: string) {
    return this.decide(session, requestId, 'reject');
  }

  @Post('api/document-access/requests/:requestId/revoke')
  @HttpCode(HttpStatus.OK)
  revoke(@CurrentSession() session: SessionPrincipal, @Param('requestId', ParseUUIDPipe) requestId: string) {
    return this.decide(session, requestId, 'revoke');
  }

  private decide(session: SessionPrincipal, requestId: string, decision: AccessDecision) {
    return this.documents.decide(session.userId, requestId, decision, session.sessionId);
  }

  private async limit(res: Response, check: () => Promise<{ allowed: boolean; retryAfter: number }>) {
    const result = await check();
    if (!result.allowed) {
      res.header('Retry-After', String(result.retryAfter));
      throw new HttpException(
        { statusCode: 429, message: 'Too many requests', retryAfter: result.retryAfter },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
