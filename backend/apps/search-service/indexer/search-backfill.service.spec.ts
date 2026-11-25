import { jest } from '@jest/globals';

import type { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { OpenSearchUnavailableError, type OpenSearchClient } from '../../../libs/search/opensearch.client';
import { SearchBackfillService } from './search-backfill.service';

const updatedAt = new Date('2026-11-22T10:00:00.000Z');

function setup() {
  const userFindMany = jest.fn<(args: unknown) => Promise<any[]>>();
  const postFindMany = jest.fn<(args: unknown) => Promise<any[]>>();
  const orgFindMany = jest.fn<(args: unknown) => Promise<any[]>>();
  const instFindMany = jest.fn<(args: unknown) => Promise<any[]>>();
  const prisma = {
    user: { findMany: userFindMany },
    post: { findMany: postFindMany },
    organization: { findMany: orgFindMany },
    institution: { findMany: instFindMany },
    $queryRaw: jest.fn<(q: unknown) => Promise<any[]>>().mockResolvedValue([{ pg_try_advisory_lock: true }]),
  } as unknown as PrismaService;
  const bulk = jest.fn<(ops: unknown) => Promise<any>>().mockResolvedValue({ indexed: 0, deleted: 0, conflicts: 0 });
  const ensureIndex = jest.fn<(name: string, def: unknown) => Promise<void>>().mockResolvedValue(undefined);
  const ensureAlias = jest.fn<(alias: string, index: string) => Promise<void>>().mockResolvedValue(undefined);
  const client = { indexPrefix: 'i2hub', bulk, ensureIndex, ensureAlias, isEnabled: () => true } as unknown as OpenSearchClient;
  const service = new SearchBackfillService(prisma, client);
  return { service, userFindMany, postFindMany, orgFindMany, instFindMany, bulk, ensureIndex, ensureAlias };
}

describe('SearchBackfillService', () => {
  it('backfills people/posts/orgs/institutions through builders and bulk writes', async () => {
    const { service, userFindMany, postFindMany, orgFindMany, instFindMany, bulk } = setup();
    userFindMany.mockResolvedValueOnce([{
      id: '11111111-1111-4111-8111-111111111111', fullName: 'Asha', username: 'asha', avatarUrl: null,
      location: 'Pune', accountRole: [], skills: [], verificationBadge: false, accountType: 'individual',
      accountState: 'active', visibility: 'public', allowAlertMatching: true, deletedAt: null,
      dateOfBirth: new Date('2000-01-01'), updatedAt, educations: [], employment: [{ title: 'Eng', organisationName: 'Acme' }],
    }]).mockResolvedValueOnce([]);
    postFindMany.mockResolvedValueOnce([{
      id: '22222222-2222-4222-8222-222222222222', postType: 'research', title: 'T', body: 'B',
      accountType: 'individual', accountId: '11111111-1111-4111-8111-111111111111', status: 'published',
      deletedAt: null, publishedAt: updatedAt, updatedAt, author: { id: 'u1', fullName: 'Asha', username: 'asha', avatarUrl: null },
    }]).mockResolvedValueOnce([]);
    orgFindMany.mockResolvedValueOnce([]);
    instFindMany.mockResolvedValueOnce([]);

    const result = await service.run();

    expect(result).toEqual({ people: 1, posts: 1, organisations: 0, institutions: 0, skipped: false });
    expect(bulk).toHaveBeenCalled();
    const personOp = (bulk.mock.calls[0]![0] as any[])[0];
    expect(personOp).toMatchObject({ type: 'index', index: 'i2hub-people-v2', document: expect.objectContaining({ headline: 'Eng · Acme', private: false, minor: false }) });
  });

  it('retries when the engine is unavailable, then finishes and sets the marker', async () => {
    jest.useFakeTimers();
    try {
      const { service, ensureIndex, userFindMany, postFindMany, orgFindMany, instFindMany } = setup();
      const redis = { get: jest.fn<() => Promise<any>>().mockResolvedValue(null), set: jest.fn<() => Promise<any>>().mockResolvedValue('OK'), del: jest.fn<() => Promise<any>>().mockResolvedValue(1) };
      (service as any).redis = redis;
      ensureIndex
        .mockRejectedValueOnce(new OpenSearchUnavailableError('ECONNREFUSED'))
        .mockRejectedValueOnce(new OpenSearchUnavailableError('ECONNREFUSED'))
        .mockResolvedValue(undefined);
      userFindMany.mockResolvedValue([]);
      postFindMany.mockResolvedValue([]);
      orgFindMany.mockResolvedValue([]);
      instFindMany.mockResolvedValue([]);

      const p = (service as any).runWithRetry();
      await jest.advanceTimersByTimeAsync(2_000);
      await jest.advanceTimersByTimeAsync(4_000);
      await p;

      expect(ensureIndex).toHaveBeenCalledTimes(5);
      expect(redis.set).toHaveBeenCalledWith(expect.stringContaining('search:backfill:done:v'), '1');
    } finally {
      jest.useRealTimers();
    }
  });
});
