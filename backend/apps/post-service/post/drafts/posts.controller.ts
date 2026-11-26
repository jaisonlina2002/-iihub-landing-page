import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';

import { CurrentSession } from '../../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../../identity-service/auth/session/session.types';
import { CreateDraftDto, PublishPostDto, UpdateDraftDto } from './dto/draft.dto';
import { PostsService } from './posts.service';
import { POST_TYPE_CODES } from '../post-types';

/** "ug_stem_project,thesis" -> known post type codes only (unknown ones are a 400, never silently dropped). */
function parseTypes(raw: string | undefined): string[] | undefined {
  if (raw === undefined || raw.trim() === '') return undefined;
  const types = [...new Set(raw.split(',').map((t) => t.trim()).filter(Boolean))];
  if (types.length > POST_TYPE_CODES.length || types.some((t) => !(POST_TYPE_CODES as readonly string[]).includes(t))) {
    throw new BadRequestException('types must be post type codes, comma separated.');
  }
  return types;
}

/**
 * Drafts and publishing (M2-5-PST-05). Every route needs a live session
 * (global SessionGuard); the account is taken from it, never from the request.
 *
 *   POST   /api/posts/drafts           create a draft
 *   GET    /api/posts/drafts           the account's own drafts
 *   GET    /api/posts/published        the account's own published posts
 *   GET    /api/posts/:postId          one post of the account
 *   PATCH  /api/posts/:postId          edit a draft (needs expectedVersion)
 *   DELETE /api/posts/:postId          delete one of the account's own posts
 *   POST   /api/posts/:postId/publish  publish, spending exactly one credit
 */
@Controller('api/posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Post('drafts')
  async createDraft(@CurrentSession() session: SessionPrincipal, @Body() dto: CreateDraftDto) {
    return { post: await this.posts.createDraft(session.userId, dto) };
  }

  // Declared before ':postId' so "drafts" is never read as a post id.
  @Get('drafts')
  async listDrafts(
    @CurrentSession() session: SessionPrincipal,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ) {
    return this.posts.listDrafts(session.userId, { limit, offset });
  }

  // Also declared before ':postId'.
  @Get('published')
  async listPublished(
    @CurrentSession() session: SessionPrincipal,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('types') types?: string,
  ) {
    return this.posts.listPublished(session.userId, { limit, offset, types: parseTypes(types) });
  }

  @Get(':postId')
  async get(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
  ) {
    return { post: await this.posts.getPost(session.userId, postId) };
  }

  @Patch(':postId')
  async updateDraft(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() dto: UpdateDraftDto,
  ) {
    return { post: await this.posts.updateDraft(session.userId, postId, dto) };
  }

  @Delete(':postId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deletePost(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
  ): Promise<void> {
    await this.posts.deletePost(session.userId, postId);
  }

  /** Repeating this call is safe: the second answer is the same post, `charged: false`. */
  @Post(':postId/publish')
  @HttpCode(HttpStatus.OK)
  async publish(
    @CurrentSession() session: SessionPrincipal,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() dto: PublishPostDto = {},
  ) {
    return this.posts.publish(session.userId, postId, { notifyStudents: dto?.notifyStudents });
  }
}
