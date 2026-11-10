import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { CurrentSession } from '../../auth/session/session.decorators';
import type { SessionPrincipal } from '../../auth/session/session.types';
import { ATTACHMENT_UPLOAD, type IncomingFile } from './attachment-policy';
import { PostAttachmentsService } from './post-attachments.service';
import { AttachmentTooLargeFilter, TempUploadCleanupInterceptor } from './upload-cleanup';
import { UploadRateLimitGuard } from './upload-rate-limit.guard';

/**
 * Attachments of one post or draft (M2-5-PST-03). Every route needs a live
 * session (global SessionGuard) and an account that owns the post.
 */
@Controller('api/posts/:postId/attachments')
export class PostAttachmentsController {
  constructor(private readonly attachments: PostAttachmentsService) {}

  /** multipart/form-data with exactly one part: the file, in field "file". */
  @Post()
  @UseGuards(UploadRateLimitGuard)
  @UseFilters(AttachmentTooLargeFilter)
  @UseInterceptors(FileInterceptor(ATTACHMENT_UPLOAD.FIELD), TempUploadCleanupInterceptor)
  async upload(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @UploadedFile() file: IncomingFile | undefined,
  ) {
    return { attachment: await this.attachments.upload(session.userId, postId, file) };
  }

  @Get()
  async list(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
  ) {
    return { attachments: await this.attachments.list(session.userId, postId) };
  }

  /** The file itself, only once it has been scanned clean. */
  @Get(':attachmentId/file')
  async download(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.attachments.download(session.userId, postId, attachmentId);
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

  @Delete(':attachmentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ): Promise<void> {
    await this.attachments.remove(session.userId, postId, attachmentId);
  }
}
