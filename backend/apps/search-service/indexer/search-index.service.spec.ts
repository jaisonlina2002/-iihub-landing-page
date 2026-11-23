import { jest } from '@jest/globals';

import type { PrismaService } from '../../../libs/database/postgres/prisma.service';
import type { OpenSearchClient, OpenSearchBulkOperation } from '../../../libs/search/opensearch.client';
import { SearchIndexService } from './search-index.service';

const personId = '11111111-1111-4111-8111-111111111111';
const postId = '22222222-2222-4222-8222-222222222222';
const institutionId = '44444444-4444-4444-8444-444444444444';
const updatedAt = new Date('2026-11-22T10:00:00.000Z');

function setup() {
  const userFind = jest.fn<(args: unknown) => Promise<unknown>>();
  const postFind = jest.fn<(args: unknown) => Promise<unknown>>();
  const organisationFind = jest.fn<(args: unknown) => Promise<unknown>>();
  const institutionFind = jest.fn<(args: unknown) => Promise<unknown>>();
  const prisma = {
    user: { findUnique: userFind },
    post: { findUnique: postFind },
    organization: { findUnique: organisationFind },
    institution: { findUnique: institutionFind },
  } as unknown as PrismaService;

  const bulk = jest.fn<(operations: unknown) => Promise<unknown>>();
  bulk.mockResolvedValue({ indexed: 0, deleted: 0, conflicts: 0 });
  const ensureIndex = jest.fn<(name: string, definition: unknown) => Promise<unknown>>();
  ensureIndex.mockResolvedValue(undefined);
  const ensureAlias = jest.fn<(alias: string, index: string) => Promise<unknown>>();
  ensureAlias.mockResolvedValue(undefined);
  const ensureClusterSettings = jest.fn<() => Promise<void>>();
  ensureClusterSettings.mockResolvedValue(undefined);
  const ensureIndexTemplates = jest.fn<() => Promise<void>>();
  ensureIndexTemplates.mockResolvedValue(undefined);
  const client = {
    indexPrefix: 'iihub',
    bulk,
    ensureIndex,
    ensureAlias,
    ensureClusterSettings,
    ensureIndexTemplates,
  } as unknown as OpenSearchClient;

  return {
    service: new SearchIndexService(prisma, client),
    userFind,
    postFind,
    organisationFind,
    institutionFind,
    bulk,
    ensureIndex,
    ensureAlias,
    ensureClusterSettings,
    ensureIndexTemplates,
  };
}

function personRow(change: Record<string, unknown> = {}) {
  return {
    id: personId,
    fullName: 'Asha Rao',
    username: 'asha.rao',
    avatarUrl: null,
    location: 'Pune',
    accountRole: ['student'],
    skills: ['TypeScript'],
    verificationBadge: false,
    accountType: 'individual',
    accountState: 'active',
    visibility: 'public',
    allowAlertMatching: true,
    deletedAt: null,
    dateOfBirth: new Date('2000-01-01T00:00:00.000Z'),
    updatedAt,
    educations: [{ institutionName: 'IIT Bombay' }],
    employment: [{ title: 'Engineer', organisationName: 'Acme Labs' }],
    ...change,
  };
}

function operations(bulk: jest.Mock): OpenSearchBulkOperation[] {
  return bulk.mock.calls[0]![0] as OpenSearchBulkOperation[];
}

describe('SearchIndexService', () => {
  it('applies cluster settings, templates, and creates the three versioned indices and aliases', async () => {
    const { service, ensureIndex, ensureAlias, ensureClusterSettings, ensureIndexTemplates } = setup();

    await service.ensureIndices();

    expect(ensureClusterSettings).toHaveBeenCalledTimes(1);
    expect(ensureIndexTemplates).toHaveBeenCalledTimes(1);
    expect(ensureIndex.mock.calls.map((call) => call[0])).toEqual([
      'iihub-people-v1',
      'iihub-posts-v1',
      'iihub-organisations-v1',
    ]);
    expect(ensureAlias).toHaveBeenCalledWith('iihub-people', 'iihub-people-v1');
    expect(ensureAlias).toHaveBeenCalledWith('iihub-posts', 'iihub-posts-v1');
    expect(ensureAlias).toHaveBeenCalledWith('iihub-organisations', 'iihub-organisations-v1');
  });

  it('indexes a public person from the current row', async () => {
    const { service, userFind, bulk } = setup();
    userFind.mockResolvedValue(personRow());

    const result = await service.applyBatch([{ subject: 'i2hub.profile.profile.updated.v1', payload: { userId: personId } }]);

    expect(result).toEqual({ events: 1, unique: 1, indexed: 1, deleted: 0, ignored: 0 });
    expect(bulk).toHaveBeenCalledTimes(1);
    expect(operations(bulk)).toEqual([
      {
        type: 'index',
        index: 'iihub-people-v1',
        id: personId,
        version: updatedAt.getTime(),
        document: expect.objectContaining({
          kind: 'person',
          id: personId,
          usernameSearch: 'asha.rao',
          headline: 'Engineer · Acme Labs',
          private: false,
          minor: false,
          schools: ['IIT Bombay'],
          employers: ['Acme Labs'],
        }),
      },
    ]);
  });

  it('indexes a private profile as card-only and deletes missing/suspended people', async () => {
    const { service, userFind, bulk } = setup();
    userFind
      .mockResolvedValueOnce(personRow({ visibility: 'private' }))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(personRow({ accountState: 'suspended' }));

    const result = await service.applyBatch([
      { subject: 'i2hub.profile.profile.updated.v1', payload: { userId: personId } },
      { subject: 'i2hub.identity.user.deleted.v1', payload: { userId: '55555555-5555-4555-8555-555555555555' } },
      { subject: 'i2hub.identity.user.updated.v1', payload: { userId: '66666666-6666-4666-8666-666666666666' } },
    ]);

    expect(result).toMatchObject({ unique: 3, indexed: 1, deleted: 2 });
    const ops = operations(bulk);
    expect(ops[0]).toMatchObject({
      type: 'index',
      document: expect.objectContaining({
        private: true,
        minor: false,
        location: null,
        schools: [],
        employers: [],
        skills: [],
        verified: false,
        headline: 'Engineer · Acme Labs',
        usernameSearch: 'asha.rao',
      }),
    });
    expect(ops[1].type).toBe('delete');
    expect(ops[2].type).toBe('delete');
  });

  it('reads and writes one document when a batch repeats an entity', async () => {
    const { service, userFind, bulk } = setup();
    userFind.mockResolvedValue(personRow());

    await service.applyBatch([
      { subject: 'i2hub.profile.profile.updated.v1', payload: { userId: personId } },
      { subject: 'i2hub.identity.user.updated.v1', payload: { userId: personId } },
    ]);

    expect(userFind).toHaveBeenCalledTimes(1);
    expect(operations(bulk)).toHaveLength(1);
  });

  it('ignores events search does not index and payloads with no id', async () => {
    const { service, userFind, bulk } = setup();

    const result = await service.applyBatch([
      { subject: 'i2hub.relationship.connection.accepted.v1', payload: { userId: personId } },
      { subject: 'i2hub.profile.profile.updated.v1', payload: {} },
    ]);

    expect(result).toEqual({ events: 2, unique: 0, indexed: 0, deleted: 0, ignored: 2 });
    expect(userFind).not.toHaveBeenCalled();
    expect(bulk).toHaveBeenCalledWith([]);
  });

  it('maps a post and its author to the posts index', async () => {
    const { service, postFind, bulk } = setup();
    postFind.mockResolvedValue({
      id: postId,
      postType: 'ug_stem_project',
      title: 'A small compiler',
      body: 'TypeScript',
      accountType: 'individual',
      accountId: personId,
      status: 'published',
      deletedAt: null,
      publishedAt: new Date('2026-11-21T09:00:00.000Z'),
      updatedAt,
      author: { id: personId, fullName: 'Asha Rao', username: 'asha.rao', avatarUrl: null },
    });

    await service.applyBatch([{ subject: 'i2hub.post.post.published.v1', payload: { postId } }]);

    expect(operations(bulk)[0]).toMatchObject({
      type: 'index',
      index: 'iihub-posts-v1',
      id: postId,
      document: expect.objectContaining({ kind: 'post', authorId: personId, title: 'A small compiler' }),
    });
  });

  it('maps an institution id to its document id', async () => {
    const { service, institutionFind, bulk } = setup();
    institutionFind.mockResolvedValue({
      institutionId,
      name: 'IIT Bombay',
      slug: 'iit-bombay',
      logoUrl: null,
      city: 'Mumbai',
      verified: true,
      type: 'college',
      status: 'approved',
      deletedAt: null,
      updatedAt,
    });

    await service.applyBatch([{ subject: 'i2hub.organization.institution.updated.v1', payload: { institutionId } }]);

    expect(operations(bulk)[0]).toMatchObject({
      type: 'index',
      index: 'iihub-organisations-v1',
      id: institutionId,
      document: expect.objectContaining({ kind: 'institution', name: 'IIT Bombay' }),
    });
  });
});
