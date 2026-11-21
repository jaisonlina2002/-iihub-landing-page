import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { RateLimitService } from '../../../libs/rate-limit/rate-limit.service';
import { AffiliationsService, type PageKind } from './affiliations.service';
import { PeopleQueryDto, SearchPagesQueryDto } from './dto/affiliations.dto';

const KINDS: readonly PageKind[] = ['organization', 'institution'];

/**
 * People on organisation and institution pages. Every route needs a session
 * (the global SessionGuard): the People tab is for signed-in users only.
 */
@Controller('api/affiliations')
export class AffiliationsController {
  constructor(
    private readonly affiliations: AffiliationsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** Pages a profile entry can link to, by name (the profile picker). */
  @Get('pages')
  async searchPages(
    @CurrentSession() session: SessionPrincipal,
    @Query() query: SearchPagesQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Typing fires a call per pause: the shared per-person search bucket.
    const limit = await this.rateLimit.checkSearch(session.userId);
    if (!limit.allowed) {
      res.header('Retry-After', String(limit.retryAfter));
      throw new HttpException(
        { statusCode: 429, message: 'Too many requests', retryAfter: limit.retryAfter },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return this.affiliations.searchPages(query.q, query.kind);
  }

  /** A page's People tab: public profiles linked to it, current first. */
  @Get('pages/:kind/:slug/people')
  people(
    @Param('kind') kind: string,
    @Param('slug') slug: string,
    @Query() query: PeopleQueryDto,
  ) {
    if (!KINDS.includes(kind as PageKind)) {
      throw new HttpException('That organisation or institution page was not found.', HttpStatus.NOT_FOUND);
    }
    return this.affiliations.peopleOf(kind as PageKind, slug.slice(0, 120), query);
  }
}
