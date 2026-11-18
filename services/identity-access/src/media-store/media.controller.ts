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
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  PayloadTooLargeException,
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

import { CurrentSession, Public } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { TempUploadCleanupInterceptor } from '../post/attachments/upload-cleanup';
import { UploadRateLimitGuard } from '../post/attachments/upload-rate-limit.guard';
import { type IncomingImage, MEDIA_MESSAGES, MEDIA_STORE, MediaAssetsService } from './media-assets.service';
import { InvalidMediaPathError, publicVariantPath } from './media-layout';
import { MediaObjectNotFoundError, MediaStore } from './media-store';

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

/**
 * Serves public display sizes from the API for development (and as a fallback
 * when no media host is configured). On staging and production the media host
 * (Caddy reading /srv/media/public read-only, or the bucket behind a load
 * balancer) serves these paths directly; set MEDIA_SERVE_PUBLIC=off there.
 * Only public display sizes: private files never have a route here.
 */
@Controller('media')
export class MediaPublicController {
  constructor(@Inject(MEDIA_STORE) private readonly store: MediaStore) {}

  @Public()
  @Get('v/:a/:b/:id/:version/:file')
  async variant(
    @Param('a') a: string,
    @Param('b') b: string,
    @Param('id') id: string,
    @Param('version') version: string,
    @Param('file') file: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    if (process.env.MEDIA_SERVE_PUBLIC === 'off') throw new NotFoundException();
    const width = /^([0-9]{2,4})\.webp$/.exec(file);
    let relative: string;
    try {
      if (!width || !/^[0-9]{1,7}$/.test(version)) throw new InvalidMediaPathError('shape');
      relative = publicVariantPath(id, Number(version), Number(width[1]));
      if (relative !== `public/v/${a}/${b}/${id}/${version}/${file}`) throw new InvalidMediaPathError('shard');
    } catch {
      throw new NotFoundException();
    }
    try {
      const content = await this.store.read(relative);
      response.set({
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cross-Origin-Resource-Policy': 'cross-origin',
        // Safe: a changed image always gets a new version in its path.
        'Cache-Control': 'public, max-age=31536000, immutable',
      });
      return new StreamableFile(content, { type: 'image/webp' });
    } catch (error) {
      if (error instanceof MediaObjectNotFoundError) throw new NotFoundException();
      throw error;
    }
  }
}
