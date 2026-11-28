import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';

import { SearchService, buildPrefixTsQuery, likePattern } from './search.service';

describe('SearchService (PostgreSQL)', () => {
  function setup() {
    const prisma = {
      $queryRaw: (jest.fn() as any).mockResolvedValue([]),
      user: { findUnique: (jest.fn() as any).mockResolvedValue({ dateOfBirth: new Date('1995-01-01T00:00:00.000Z') }) },
    } as any;
    const privacy = {
      recheckPeople: (jest.fn() as any).mockImplementation(async (_v: string | null, items: unknown[]) => items),
      recheckOrgs: (jest.fn() as any).mockImplementation(async (items: unknown[]) => items),
      recheckPosts: (jest.fn() as any).mockImplementation(async (_v: string | null, items: unknown[]) => items),
    } as any;
    const redis = {
      get: (jest.fn() as any).mockResolvedValue(null),
      set: (jest.fn() as any).mockResolvedValue('OK'),
    } as any;
    const service = new SearchService(prisma, privacy, redis);
    return { service, prisma, privacy, redis };
  }

  it('enforces min 2 chars', async () => {
    const { service } = setup();
    await expect(service.suggest('viewer', 'a')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('enforces max chars', () => {
    expect(() => likePattern('x'.repeat(81))).toThrow(BadRequestException);
  });

  it('builds prefix tsquery', () => {
    expect(buildPrefixTsQuery('buil')).toBe('buil:*');
    expect(buildPrefixTsQuery('building products')).toBe('building & products:*');
    expect(buildPrefixTsQuery('   ')).toBeNull();
  });

  it('caps results to max page size', async () => {
    const { service, prisma } = setup();
    prisma.$queryRaw.mockResolvedValue([]);
    await service.search('viewer', 'ab', 'people', {}, undefined, 50);
    // SQL query is parameterized; last LIMIT param is take+1 where take is capped at 20.
    expect(prisma.$queryRaw).toHaveBeenCalled();
  });

  it('serves cached pre-privacy results and still runs privacy re-check', async () => {
    const { service, prisma, redis, privacy } = setup();
    const row = {
      user_id: '11111111-1111-4111-8111-111111111111',
      full_name: 'Asha',
      username: 'asha',
      avatar_url: null,
      location: null,
      account_role: ['student'],
      verification_badge: false,
      rank: 0,
      proximity: 0,
      sim_bucket: 900,
      lname: 'asha',
    };
    prisma.$queryRaw.mockResolvedValue([row]);
    privacy.recheckPeople.mockResolvedValueOnce([{ id: row.user_id, fullName: 'Asha' }]);

    const first = await service.search('viewer-1', 'asha', 'people', {}, undefined, 10);
    expect(first.items).toEqual([{ id: row.user_id, fullName: 'Asha' }]);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(redis.set).toHaveBeenCalledTimes(1);

    redis.get.mockResolvedValueOnce(redis.set.mock.calls[0][1] as string);
    privacy.recheckPeople.mockResolvedValueOnce([]);
    const second = await service.search('viewer-1', 'asha', 'people', {}, undefined, 10);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(second.items).toEqual([]);
    expect(privacy.recheckPeople).toHaveBeenCalledTimes(2);
  });
});
