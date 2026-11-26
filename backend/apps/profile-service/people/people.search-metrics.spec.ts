import { BadRequestException, HttpException } from '@nestjs/common';
import { jest } from '@jest/globals';
import type { Response } from 'express';

import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import type { RateLimitService } from '../../../libs/rate-limit/rate-limit.service';
import type { SearchService } from '../../search-service/search/search.service';
import { PeopleController } from './people.controller';
import type { PeopleService } from './people.service';

/**
 * The two search routes are the only place the request surface is known, so
 * this is where the metric kind and outcome are chosen. The stubs replace the
 * database and Redis: the test is about what reaches the registry.
 */
describe('PeopleController search metrics', () => {
  const session = { userId: 'viewer-1' } as SessionPrincipal;

  let controller: PeopleController;
  let metrics: SearchMetricsService;
  let search: { suggest: jest.Mock<() => Promise<unknown>>; search: jest.Mock<() => Promise<unknown>> };
  let rateLimit: {
    checkSearch: jest.Mock<() => Promise<unknown>>;
    checkSearchSuggest: jest.Mock<() => Promise<unknown>>;
    checkSearchResults: jest.Mock<() => Promise<unknown>>;
  };

  const response = () => ({ header: jest.fn() }) as unknown as Response;

  beforeEach(() => {
    metrics = new SearchMetricsService();
    search = {
      suggest: jest.fn<() => Promise<unknown>>(),
      search: jest.fn<() => Promise<unknown>>(),
    };
    rateLimit = {
      checkSearch: jest.fn<() => Promise<unknown>>().mockResolvedValue({ allowed: true, retryAfter: 0, count: 1 }),
      checkSearchSuggest: jest.fn<() => Promise<unknown>>().mockResolvedValue({ allowed: true, retryAfter: 0, count: 1 }),
      checkSearchResults: jest.fn<() => Promise<unknown>>().mockResolvedValue({ allowed: true, retryAfter: 0, count: 1 }),
    };
    controller = new PeopleController(
      {} as PeopleService,
      search as unknown as SearchService,
      rateLimit as unknown as RateLimitService,
      metrics,
    );
  });

  it('measures a typeahead that found something as ok', async () => {
    search.suggest.mockResolvedValue({ people: [{ id: 'person-1' }], orgs: [], posts: [] });

    const result = await controller.suggest(session, { q: 'priya' }, response(), '127.0.0.1');

    expect(result.people).toHaveLength(1);
    expect(search.suggest).toHaveBeenCalledWith('viewer-1', 'priya');
    const text = await metrics.registry.metrics();
    expect(text).toContain('i2hub_search_requests_total{kind="suggest",outcome="ok"} 1');
  });

  it('measures a typeahead with no hits as zero', async () => {
    search.suggest.mockResolvedValue({ people: [], orgs: [], posts: [] });

    await controller.suggest(session, { q: 'zzzz' }, response(), '127.0.0.1');

    const text = await metrics.registry.metrics();
    expect(text).toContain('i2hub_search_requests_total{kind="suggest",outcome="zero"} 1');
  });

  it('counts a rate-limited request without searching', async () => {
    rateLimit.checkSearchSuggest.mockResolvedValue({ allowed: false, retryAfter: 7, count: 61 });
    const responseStub = response();

    let caught: unknown;
    try {
      await controller.suggest(session, { q: 'priya' }, responseStub, '127.0.0.1');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(HttpException);
    expect((caught as HttpException).getStatus()).toBe(429);
    expect(responseStub.header).toHaveBeenCalledWith('Retry-After', '7');
    expect(search.suggest).not.toHaveBeenCalled();
    const text = await metrics.registry.metrics();
    expect(text).toContain('i2hub_search_requests_total{kind="suggest",outcome="rate_limited"} 1');
  });

  it('labels a results page by the kind that was asked for', async () => {
    search.search.mockResolvedValue({ items: [{ id: 'post-1' }], nextCursor: null });

    await controller.results(session, { q: 'hiring', kind: 'posts' }, response(), '127.0.0.1');

    expect(search.search).toHaveBeenCalledWith(
      'viewer-1',
      'hiring',
      'posts',
      { school: undefined, org: undefined, city: undefined },
      undefined,
      undefined,
    );
    const text = await metrics.registry.metrics();
    expect(text).toContain('i2hub_search_requests_total{kind="posts",outcome="ok"} 1');
  });

  it('measures an empty results page as zero', async () => {
    search.search.mockResolvedValue({ items: [], nextCursor: null });

    await controller.results(session, { q: 'hiring', kind: 'people' }, response(), '127.0.0.1');

    const text = await metrics.registry.metrics();
    expect(text).toContain('i2hub_search_requests_total{kind="people",outcome="zero"} 1');
  });

  it('counts a refused query as invalid, not as a service error', async () => {
    search.search.mockRejectedValue(new BadRequestException('Invalid cursor'));

    await expect(controller.results(session, { q: 'priya' }, response(), '127.0.0.1')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    const text = await metrics.registry.metrics();
    expect(text).toContain('i2hub_search_requests_total{kind="people",outcome="invalid"} 1');
  });

  it('never writes the query into the scrape', async () => {
    search.suggest.mockResolvedValue({ people: [{ id: 'person-1' }], orgs: [], posts: [] });

    await controller.suggest(session, { q: 'priya-secret-query' }, response(), '127.0.0.1');

    const text = await metrics.registry.metrics();
    expect(text).not.toContain('priya-secret-query');
    expect(text).not.toContain('viewer-1');
  });
});
