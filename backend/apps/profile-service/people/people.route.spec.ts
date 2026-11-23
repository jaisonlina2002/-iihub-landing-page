import { CanActivate, ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

import { SessionGuard } from '../../identity-service/auth/session/session.guard';
import { RateLimitService } from '../../../libs/rate-limit/rate-limit.service';
import { SearchMetricsService } from '../../../libs/metrics/search-metrics.service';
import { PeopleController, PeopleSearchController } from './people.controller';
import { PeopleService } from './people.service';
import { SearchService } from '../../search-service/search/search.service';

class AllowGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    req.auth = req.auth ?? { userId: 'viewer-1', sessionId: 's1', accountType: 'individual', accountState: 'active' };
    return true;
  }
}

describe('People routes', () => {
  let app: INestApplication<App>;
  const people = { profile: jest.fn() } as any;
  const search = {
    suggest: (jest.fn() as any).mockResolvedValue({ people: [], orgs: [], posts: [] }),
    search: (jest.fn() as any).mockResolvedValue({ items: [], nextCursor: null }),
  } as any;
  const rateLimit = {
    checkSearchSuggest: (jest.fn() as any).mockResolvedValue({ allowed: true, retryAfter: 0, count: 1 }),
    checkSearchResults: (jest.fn() as any).mockResolvedValue({ allowed: true, retryAfter: 0, count: 1 }),
  } as any;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PeopleController, PeopleSearchController],
      providers: [
        { provide: PeopleService, useValue: people },
        { provide: SearchService, useValue: search },
        { provide: RateLimitService, useValue: rateLimit },
        SearchMetricsService,
      ],
    })
      .overrideGuard(SessionGuard)
      .useClass(AllowGuard)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalGuards(new AllowGuard());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    rateLimit.checkSearchSuggest.mockResolvedValue({ allowed: true, retryAfter: 0, count: 1 });
    rateLimit.checkSearchResults.mockResolvedValue({ allowed: true, retryAfter: 0, count: 1 });
    search.suggest.mockResolvedValue({ people: [], orgs: [], posts: [] });
    search.search.mockResolvedValue({ items: [], nextCursor: null });
  });

  it('GET /api/people/search reaches search, not the profile route', async () => {
    await request(app.getHttpServer()).get('/api/people/search?q=test').expect(200);

    expect(search.search).toHaveBeenCalled();
    expect(people.profile).not.toHaveBeenCalled();
  });

  it('GET /api/people/:username still returns the profile', async () => {
    people.profile.mockResolvedValue({ view: 'full', username: 'realuser' });

    const res = await request(app.getHttpServer()).get('/api/people/realuser').expect(200);

    expect(people.profile).toHaveBeenCalledWith('viewer-1', 'realuser');
    expect(res.body).toMatchObject({ view: 'full', username: 'realuser' });
    expect(search.search).not.toHaveBeenCalled();
  });
});
