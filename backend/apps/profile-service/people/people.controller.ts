import { Controller, Get, HttpException, HttpStatus, Ip, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';

import { CurrentSession, OptionalAuth, OptionalSession } from '../../identity-service/auth/session/session.decorators';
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

  /** Typeahead: a few people, organisations and posts. */
  @OptionalAuth()
  @Get(['search/suggest', 'people/search/suggest'])
  async suggest(
    @OptionalSession() session: SessionPrincipal | null,
    @Query() query: SuggestQueryDto,
    @Res({ passthrough: true }) res: Response,
    @Ip() ip: string,
  ) {
    return this.metrics.measure(
      'suggest',
      async () => {
        await this.throttle(session?.userId ?? null, ip, res, 'suggest');
        return this.search.suggest(session?.userId ?? null, query.q);
      },
      (result) => result.people.length === 0 && result.orgs.length === 0 && result.posts.length === 0,
    );
  }

  /** Full results for one kind, with filters (people) and a cursor. */
  @OptionalAuth()
  @Get(['search', 'people/search'])
  async results(
    @OptionalSession() session: SessionPrincipal | null,
    @Query() query: SearchQueryDto,
    @Res({ passthrough: true }) res: Response,
    @Ip() ip: string,
  ) {
    const kind = query.kind ?? 'people';
    return this.metrics.measure(
      kind,
      async () => {
        await this.throttle(session?.userId ?? null, ip, res, 'results');
        return this.search.search(
          session?.userId ?? null,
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

  /** Real people for the feed's discovery cards, ranked from live profile data. */
  @Get('people/discover/:role')
  discover(@Param('role') role: string) {
    return this.people.discover(role);
  }

  /** Another person's profile page, by username. */
  @Get('people/:username')
  profile(@CurrentSession() session: SessionPrincipal, @Param('username') username: string) {
    return this.people.profile(session.userId, username);
  }

  private async throttle(userId: string | null, ip: string, res: Response, kind: 'suggest' | 'results') {
    const limit =
      kind === 'suggest'
        ? await this.rateLimit.checkSearchSuggest(userId, ip)
        : await this.rateLimit.checkSearchResults(userId, ip);
    if (!limit.allowed) {
      res.header('Retry-After', String(limit.retryAfter));
      throw new HttpException({ statusCode: 429, message: 'Too many requests', retryAfter: limit.retryAfter }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}

@Controller('people')
export class PeopleSearchController {
  constructor(
    private readonly search: SearchService,
    private readonly rateLimit: RateLimitService,
    private readonly metrics: SearchMetricsService,
  ) {}

  @OptionalAuth()
  @Get('search/suggest')
  async suggest(
    @OptionalSession() session: SessionPrincipal | null,
    @Query() query: SuggestQueryDto,
    @Res({ passthrough: true }) res: Response,
    @Ip() ip: string,
  ) {
    return this.metrics.measure(
      'suggest',
      async () => {
        await this.throttle(session?.userId ?? null, ip, res, 'suggest');
        return this.search.suggest(session?.userId ?? null, query.q);
      },
      (result) => result.people.length === 0 && result.orgs.length === 0 && result.posts.length === 0,
    );
  }

  @OptionalAuth()
  @Get('search')
  async results(
    @OptionalSession() session: SessionPrincipal | null,
    @Query() query: SearchQueryDto,
    @Res({ passthrough: true }) res: Response,
    @Ip() ip: string,
  ) {
    const kind = query.kind ?? 'people';
    return this.metrics.measure(
      kind,
      async () => {
        await this.throttle(session?.userId ?? null, ip, res, 'results');
        return this.search.search(
          session?.userId ?? null,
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

  private async throttle(userId: string | null, ip: string, res: Response, kind: 'suggest' | 'results') {
    const limit =
      kind === 'suggest'
        ? await this.rateLimit.checkSearchSuggest(userId, ip)
        : await this.rateLimit.checkSearchResults(userId, ip);
    if (!limit.allowed) {
      res.header('Retry-After', String(limit.retryAfter));
      throw new HttpException({ statusCode: 429, message: 'Too many requests', retryAfter: limit.retryAfter }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
