import { Controller, Get, Inject, NotFoundException, Param, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';

import { Public } from '../auth/session/session.decorators';
import { MEDIA_STORE } from './media-assets.service';
import { parsePublicImagePath, publicVariantPath } from './media-layout';
import { MediaObjectNotFoundError, MediaStore } from './media-store';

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
  @Get(':folder/:a/:b/:id/:version/:file')
  async variant(
    @Param('folder') folder: string,
    @Param('a') a: string,
    @Param('b') b: string,
    @Param('id') id: string,
    @Param('version') version: string,
    @Param('file') file: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    if (process.env.MEDIA_SERVE_PUBLIC === 'off') throw new NotFoundException();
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
