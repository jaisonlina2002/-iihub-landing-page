import { Controller, Get, HttpException, HttpStatus, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { RateLimitService } from '../../../libs/rate-limit/rate-limit.service';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import { SearchQueryDto, SuggestQueryDto } from '../../search-service/search/dto/search-query.dto';
import { PeopleService } from './people.service';
import { SearchService } from '../../search-service/search/search.service';

@Controller('api')
export class PeopleController {
  constructor(
    private readonly people: PeopleService,
    private readonly search: SearchService,
    private readonly rateLimit: RateLimitService,
    private readonly metrics: SearchMetricsService,
  ) {}

  /** Another person's profile page, by username. */
  @Get('people/:username')
  profile(@CurrentSession() session: SessionPrincipal, @Param('username') username: string) {
    return this.people.profile(session.userId, username);
  }

  /** Typeahead: a few people, organisations and posts. */
  @Get('search/suggest')
  async suggest(@CurrentSession() session: SessionPrincipal, @Query() query: SuggestQueryDto, @Res({ passthrough: true }) res: Response) {
    return this.metrics.measure(
      'suggest',
      async () => {
        await this.throttle(session.userId, res);
        return this.search.suggest(session.userId, query.q);
      },
      (result) => result.people.length === 0 && result.orgs.length === 0 && result.posts.length === 0,
    );
  }

  /** Full results for one kind, with filters (people) and a cursor. */
  @Get('search')
  async results(@CurrentSession() session: SessionPrincipal, @Query() query: SearchQueryDto, @Res({ passthrough: true }) res: Response) {
    const kind = query.kind ?? 'people';
    return this.metrics.measure(
      kind,
      async () => {
        await this.throttle(session.userId, res);
        return this.search.search(
          session.userId,
          query.q,
          kind,
          { school: query.school, org: query.org, city: query.city },
          query.cursor,
          query.limit,
        );
      },
      (result) => result.items.length === 0,
    );
  }

  private async throttle(userId: string, res: Response) {
    const limit = await this.rateLimit.checkSearch(userId);
    if (!limit.allowed) {
      res.header('Retry-After', String(limit.retryAfter));
      throw new HttpException({ statusCode: 429, message: 'Too many requests', retryAfter: limit.retryAfter }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
