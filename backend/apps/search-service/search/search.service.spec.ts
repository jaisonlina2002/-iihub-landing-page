import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';

import { OpenSearchUnavailableError } from '../../../libs/search/opensearch.client';
import { SearchService } from './search.service';

function osHit(source: Record<string, unknown>, sort: unknown[] = [1, 'a', 'id']) {
  return { _source: source, sort };
}

describe('SearchService (OpenSearch query rules)', () => {
  function setup() {
    const prisma = {
      $queryRaw: (jest.fn() as any),
      user: { findUnique: (jest.fn() as any).mockResolvedValue({ dateOfBirth: new Date('1995-01-01T00:00:00.000Z') }) },
      institutionAssociation: { findMany: (jest.fn() as any).mockResolvedValue([]) },
      institutionMember: { findMany: (jest.fn() as any).mockResolvedValue([]) },
    } as any;
    const os = {
      isEnabled: (jest.fn() as any).mockReturnValue(true),
      indexPrefix: 'i2hub',
      search: (jest.fn() as any),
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
    const metrics = {
      recordFallback: jest.fn(),
    } as any;
    const service = new SearchService(prisma, os, privacy, redis, metrics);
    return { service, prisma, os, privacy, redis, metrics };
  }

  it('enforces min 2 chars and max 20 results', async () => {
    const { service, os } = setup();
    os.search.mockResolvedValue({ hits: { hits: [] } });

    await expect(service.suggest('viewer', 'a')).rejects.toBeInstanceOf(BadRequestException);
    await service.search('viewer', 'ab', 'people', {}, undefined, 50);
    expect(os.search.mock.calls[0][1].size).toBe(21);
  });

  it('hides minors from signed-out people search and suggest', async () => {
    const { service, os } = setup();
    os.search.mockResolvedValue({ hits: { hits: [] } });

    await service.search(null, 'asha', 'people', {}, undefined, 10);
    const peopleBody = os.search.mock.calls[0][1];
    expect(peopleBody.query.bool.filter).toEqual(expect.arrayContaining([{ term: { minor: false } }]));

    os.search.mockClear();
    os.search.mockResolvedValue({ hits: { hits: [] } });
    await service.suggest(null, 'asha');
    for (const call of os.search.mock.calls) {
      const body = call[1];
      if (body.query?.bool?.filter) {
        expect(body.query.bool.filter).toEqual(expect.arrayContaining([{ term: { minor: false } }]));
      }
    }
  });

  it('does not apply minor filter for signed-in viewers', async () => {
    const { service, os } = setup();
    os.search.mockResolvedValue({ hits: { hits: [] } });

    await service.search('viewer', 'asha', 'people', {}, undefined, 10);
    const peopleBody = os.search.mock.calls[0][1];
    expect(peopleBody.query.bool.filter).not.toEqual(expect.arrayContaining([{ term: { minor: false } }]));
  });

  it('queries name/username typeahead fields for people (private/minor rules)', async () => {
    const { service, os } = setup();
    os.search.mockResolvedValue({ hits: { hits: [] } });

    await service.search('viewer', 'asha', 'people', {}, undefined, 10);
    const body = os.search.mock.calls[0][1];
    const should = body.query.bool.must[0].bool.should;
    const fields = should.flatMap((clause: any) => Object.keys(clause.match ?? clause.term ?? {}));
    expect(fields).toEqual(
      expect.arrayContaining(['fullName.keyword', 'usernameSearch', 'fullName.prefix', 'usernameSearch.prefix', 'fullName.text', 'usernameSearch.text', 'fullName']),
    );
    expect(fields).not.toEqual(expect.arrayContaining(['location', 'schools', 'employers', 'skills']));
  });

  it('returns suggest total around 8', async () => {
    const { service, os } = setup();
    os.search.mockImplementation(async (index: string) => {
      if (index.includes('people')) return { hits: { hits: [osHit({ id: 'p1', fullName: 'A', username: 'a', avatarUrl: null, location: null, personas: [] }), osHit({ id: 'p2', fullName: 'B', username: 'b', avatarUrl: null, location: null, personas: [] }), osHit({ id: 'p3', fullName: 'C', username: 'c', avatarUrl: null, location: null, personas: [] })] } };
      if (index.includes('organisations')) return { hits: { hits: [osHit({ id: 'o1', kind: 'organization', name: 'O1', slug: 'o1', logoUrl: null, city: null, verified: false }), osHit({ id: 'o2', kind: 'organization', name: 'O2', slug: 'o2', logoUrl: null, city: null, verified: false }), osHit({ id: 'o3', kind: 'organization', name: 'O3', slug: 'o3', logoUrl: null, city: null, verified: false })] } };
      return { hits: { hits: [osHit({ id: 't1', postType: 'post', title: 'T1', body: 'b', publishedAt: '2026-01-01T00:00:00.000Z', authorName: 'A', authorAvatarUrl: null, authorUsername: 'a' }), osHit({ id: 't2', postType: 'post', title: 'T2', body: 'b', publishedAt: '2026-01-01T00:00:00.000Z', authorName: 'A', authorAvatarUrl: null, authorUsername: 'a' })] } };
    });

    const result = await service.suggest('viewer', 'test');
    const total = result.people.length + result.orgs.length + result.posts.length;
    expect(total).toBeLessThanOrEqual(8);
    expect(result.people.length).toBe(3);
    expect(result.orgs.length).toBe(3);
    expect(result.posts.length).toBe(2);
  });

  it('falls back to Postgres when OpenSearch is unavailable', async () => {
    const { service, os, prisma, metrics } = setup();
    os.search.mockRejectedValue(new OpenSearchUnavailableError('down'));
    prisma.$queryRaw.mockResolvedValue([]);

    const result = await service.suggest('viewer', 'asha');
    expect(result).toEqual({ people: [], orgs: [], posts: [] });
    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(metrics.recordFallback).toHaveBeenCalledWith('suggest');
  });

  it('uses stable search_after cursor and returns nextCursor', async () => {
    const { service, os } = setup();
    os.search.mockResolvedValue({
      hits: {
        hits: [
          osHit({ id: 'p1', fullName: 'A', username: 'a', avatarUrl: null, location: null, personas: [] }, [1, 'a', 'p1']),
          osHit({ id: 'p2', fullName: 'B', username: 'b', avatarUrl: null, location: null, personas: [] }, [1, 'b', 'p2']),
        ],
      },
    });

    const page1 = await service.search('viewer', 'ab', 'people', {}, undefined, 1);
    expect(page1.items).toHaveLength(1);
    expect(page1.nextCursor).toEqual(expect.any(String));

    os.search.mockClear();
    os.search.mockResolvedValue({ hits: { hits: [] } });
    await service.search('viewer', 'ab', 'people', {}, page1.nextCursor!, 1);
    expect(os.search.mock.calls[0][1].search_after).toEqual([1, 'a', 'p1']);
  });

  it('serves cached pre-privacy results and still runs privacy re-check', async () => {
    const { service, os, redis, privacy } = setup();
    os.search.mockResolvedValue({
      hits: {
        hits: [
          osHit({ id: 'p1', fullName: 'A', username: 'a', avatarUrl: null, location: null, personas: [] }, [1, 'a', 'p1']),
        ],
      },
    });
    privacy.recheckPeople.mockResolvedValueOnce([{ id: 'p1', fullName: 'A' }]);

    const first = await service.search('viewer-1', 'asha', 'people', {}, undefined, 10);
    expect(first.items).toEqual([{ id: 'p1', fullName: 'A' }]);
    expect(os.search).toHaveBeenCalledTimes(1);
    expect(redis.set).toHaveBeenCalledTimes(1);

    const cachedPayload = JSON.parse(redis.set.mock.calls[0][1] as string);
    redis.get.mockResolvedValueOnce(JSON.stringify(cachedPayload));
    privacy.recheckPeople.mockResolvedValueOnce([]);

    const second = await service.search('viewer-1', 'asha', 'people', {}, undefined, 10);
    expect(os.search).toHaveBeenCalledTimes(1);
    expect(second.items).toEqual([]);
    expect(privacy.recheckPeople).toHaveBeenCalledTimes(2);
  });
});
