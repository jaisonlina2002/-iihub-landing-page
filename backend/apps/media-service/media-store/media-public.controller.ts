import {
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';

import { Public } from '../../identity-service/auth/session/session.decorators';
import { MEDIA_STORE } from './media-assets.service';
import { parsePublicImagePath, publicVariantPath } from './media-layout';
import { MediaObjectNotFoundError, MediaStore } from './media-store';
import { MEDIA_URL_SIGNER, MediaUrlSigner } from './media-url-signer';

/**
 * Serves public display sizes from the API for development (and as a fallback
 * when no media host is configured). On staging and production the media host
 * (Caddy reading /srv/media/public read-only, or the bucket behind a load
 * balancer) serves these paths directly; set MEDIA_SERVE_PUBLIC=off there.
 * Only public display sizes: private files never have a route here.
 */
@Controller('media')
export class MediaPublicController {
  constructor(
    @Inject(MEDIA_STORE) private readonly store: MediaStore,
    @Inject(MEDIA_URL_SIGNER) private readonly signer: MediaUrlSigner,
  ) {}

  /**
   * Asked by the media host (Caddy forward_auth) before it serves an image:
   * 204 when the link's signature is valid and not expired, 403 otherwise.
   * Caddy passes the original request in X-Forwarded-Uri. No database work:
   * one HMAC, so it stays cheap at any traffic.
   */
  @Public()
  @Get('verify')
  @HttpCode(204)
  verify(@Headers('x-forwarded-uri') uri: string | undefined): void {
    if (!uri || !this.signer.verify(uri)) throw new ForbiddenException();
  }

  @Public()
  @Get(':folder/:a/:b/:id/:version/:file')
  async variant(
    @Param('folder') folder: string,
    @Param('a') a: string,
    @Param('b') b: string,
    @Param('id') id: string,
    @Param('version') version: string,
    @Param('file') file: string,
    @Query('e') expiry: string | undefined,
    @Query('s') signature: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    if (process.env.MEDIA_SERVE_PUBLIC === 'off') throw new NotFoundException();
    const query = new URLSearchParams({ e: expiry ?? '', s: signature ?? '' }).toString();
    if (!this.signer.verify(`/${folder}/${a}/${b}/${id}/${version}/${file}?${query}`)) {
      throw new ForbiddenException();
    }
    // Same shape check as the media host: <folder>/<ab>/<cd>/<id>/<version>/<width>.webp
    const ref = parsePublicImagePath(`${folder}/${a}/${b}/${id}/${version}/${file}`);
    if (!ref) throw new NotFoundException();
    const relative = publicVariantPath(ref.purpose, ref.id, ref.version, ref.width);
    try {
      const content = await this.store.read(relative);
      response.set({
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'Access-Control-Allow-Origin': '*',
        // The link itself expires within two hours; caching it for one is safe.
        'Cache-Control': 'private, max-age=3600',
      });
      return new StreamableFile(content, { type: 'image/webp' });
    } catch (error) {
      if (error instanceof MediaObjectNotFoundError) throw new NotFoundException();
      throw error;
    }
  }
}
