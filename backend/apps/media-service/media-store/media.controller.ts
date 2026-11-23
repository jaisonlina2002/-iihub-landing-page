import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  Delete,
  ExceptionFilter,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  PayloadTooLargeException,
  Post,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { TempUploadCleanupInterceptor } from '../../post-service/post/attachments/upload-cleanup';
import { UploadRateLimitGuard } from '../../post-service/post/attachments/upload-rate-limit.guard';
import { type IncomingImage, MEDIA_MESSAGES, MediaAssetsService } from './media-assets.service';

@Catch(PayloadTooLargeException)
export class ImageTooLargeFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(413)
      .json({ statusCode: 413, message: MEDIA_MESSAGES.TOO_LARGE, error: 'Payload Too Large' });
  }
}

/**
 * Image uploads (profile photo, cover, logos, post images). Every route needs
 * a live session (global SessionGuard); an image belongs to the person who
 * uploaded it, and features that use it check that ownership.
 */
@Controller('api/media/images')
export class MediaController {
  constructor(private readonly assets: MediaAssetsService) {}

  /**
   * multipart/form-data: "file" (the image), "purpose", optional "crop"
   * (JSON {x,y,width,height} in pixels of the upright image) and "altText".
   * Answers 202 with status "pending"; poll GET until "ready" or "rejected".
   */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(UploadRateLimitGuard)
  @UseFilters(ImageTooLargeFilter)
  @UseInterceptors(FileInterceptor('file'), TempUploadCleanupInterceptor)
  async upload(
    @CurrentSession() session: SessionPrincipal,
    @UploadedFile() file: IncomingImage | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return { image: await this.assets.upload(session.userId, file, body ?? {}) };
  }

  @Get(':id')
  async get(@CurrentSession() session: SessionPrincipal, @Param('id', ParseUUIDPipe) id: string) {
    return { image: await this.assets.get(session.userId, id) };
  }

  @Patch(':id')
  async update(
    @CurrentSession() session: SessionPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { altText?: unknown },
  ) {
    return { image: await this.assets.setAltText(session.userId, id, body?.altText) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentSession() session: SessionPrincipal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.assets.remove(session.userId, id);
  }
}
