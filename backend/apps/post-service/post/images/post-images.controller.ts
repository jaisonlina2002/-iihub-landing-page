import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';

import { CurrentSession } from '../../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../../identity-service/auth/session/session.types';
import { PostImagesService } from './post-images.service';

/**
 * The pictures of a post or draft, in order (at most 5). Every route needs a
 * live session and an account that may manage the post. The pictures
 * themselves are uploaded first through POST /api/media/images
 * (purpose post-image); this only attaches, orders and captions them.
 */
@Controller('api/posts/:postId/images')
export class PostImagesController {
  constructor(private readonly images: PostImagesService) {}

  @Get()
  async list(@CurrentSession() session: SessionPrincipal, @Param('postId', ParseUUIDPipe) postId: string) {
    return { images: await this.images.list(session.userId, postId) };
  }

  /** Body: { images: [{ assetId, caption?, altText? }] } in display order. */
  @Put()
  async set(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() body: { images?: unknown },
  ) {
    return { images: await this.images.set(session.userId, postId, body?.images ?? []) };
  }
}
