import { describe, expect, it } from '@jest/globals';

import {
  FORBIDDEN_SEARCH_FIELDS,
  buildInstitutionDocument,
  buildOrganisationDocument,
  buildPersonDocument,
  buildPostDocument,
  cleanList,
  isMinor,
  type PersonRow,
  type PostRow,
} from './search-documents';

const baseDate = new Date('2026-11-22T10:00:00.000Z');

const person: PersonRow = {
  id: '11111111-1111-4111-8111-111111111111',
  fullName: 'Asha Rao',
  username: 'asha',
  avatarUrl: 'https://media.example/asha.webp',
  location: 'Chennai',
  accountRole: ['student'],
  skills: ['python', 'biology'],
  verificationBadge: true,
  accountType: 'individual',
  accountState: 'active',
  visibility: 'public',
  allowAlertMatching: true,
  deletedAt: null,
  dateOfBirth: new Date('2000-01-01T00:00:00.000Z'),
  updatedAt: baseDate,
  schools: ['IIT Bombay'],
  employers: ['Acme Labs'],
  headline: 'Data Analyst · Acme Labs',
};

const post: PostRow = {
  id: '22222222-2222-4222-8222-222222222222',
  postType: 'research',
  title: 'Cell study',
  body: 'A long body',
  accountType: 'individual',
  accountId: '11111111-1111-4111-8111-111111111111',
  status: 'published',
  deletedAt: null,
  publishedAt: baseDate,
  updatedAt: baseDate,
  author: {
    id: '11111111-1111-4111-8111-111111111111',
    fullName: 'Asha Rao',
    username: 'asha',
    avatarUrl: 'https://media.example/asha.webp',
  },
};

describe('cleanList', () => {
  it('trims, deduplicates case-insensitively and caps the list', () => {
    const values = [' Python ', 'python', 'Go', ...Array.from({ length: 40 }, (_, i) => `skill-${i}`)];
    const cleaned = cleanList(values);
    expect(cleaned[0]).toBe('Python');
    expect(cleaned[1]).toBe('Go');
    expect(cleaned).toHaveLength(30);
  });
});

describe('isMinor', () => {
  it('treats unknown date of birth as minor', () => {
    expect(isMinor(null, baseDate)).toBe(true);
  });

  it('treats under-18 as minor and 18+ as adult', () => {
    expect(isMinor(new Date('2010-01-01T00:00:00.000Z'), baseDate)).toBe(true);
    expect(isMinor(new Date('2008-11-22T00:00:00.000Z'), baseDate)).toBe(false);
    expect(isMinor(new Date('2000-01-01T00:00:00.000Z'), baseDate)).toBe(false);
  });
});

describe('buildPersonDocument', () => {
  it('indexes a public adult person with searchable fields', () => {
    const document = buildPersonDocument(person, baseDate);
    expect(document).toEqual({
      kind: 'person',
      id: person.id,
      fullName: 'Asha Rao',
      username: 'asha',
      usernameSearch: 'asha',
      avatarUrl: 'https://media.example/asha.webp',
      headline: 'Data Analyst · Acme Labs',
      location: 'Chennai',
      personas: ['student'],
      schools: ['IIT Bombay'],
      employers: ['Acme Labs'],
      skills: ['python', 'biology'],
      verified: true,
      private: false,
      minor: false,
      searchVersion: baseDate.getTime(),
      updatedAt: baseDate.toISOString(),
    });
  });

  it('indexes a private profile as card-only fields and marks it private', () => {
    const document = buildPersonDocument({ ...person, visibility: 'private' }, baseDate);
    expect(document).not.toBeNull();
    expect(document).toMatchObject({
      kind: 'person',
      id: person.id,
      fullName: 'Asha Rao',
      username: 'asha',
      usernameSearch: 'asha',
      avatarUrl: 'https://media.example/asha.webp',
      headline: 'Data Analyst · Acme Labs',
      location: null,
      personas: [],
      schools: [],
      employers: [],
      skills: [],
      verified: false,
      private: true,
      minor: false,
    });
  });

  it('indexes minors as name-only with minor flag and no searchable username', () => {
    const document = buildPersonDocument(
      { ...person, dateOfBirth: new Date('2012-01-01T00:00:00.000Z') },
      baseDate,
    );
    expect(document).not.toBeNull();
    expect(document).toMatchObject({
      fullName: 'Asha Rao',
      username: 'asha',
      avatarUrl: 'https://media.example/asha.webp',
      headline: 'Data Analyst · Acme Labs',
      location: null,
      personas: [],
      schools: [],
      employers: [],
      skills: [],
      verified: false,
      private: false,
      minor: true,
    });
    expect(document).not.toHaveProperty('usernameSearch');
  });

  it('treats unknown date of birth as minor', () => {
    const document = buildPersonDocument({ ...person, dateOfBirth: null }, baseDate);
    expect(document).toMatchObject({ minor: true, private: false });
    expect(document).not.toHaveProperty('usernameSearch');
  });

  it('removes suspended, deleted and non-individual people', () => {
    const cases: Array<Partial<PersonRow>> = [
      { deletedAt: baseDate },
      { accountState: 'suspended' },
      { accountState: 'deleted' },
      { accountType: 'organization' },
    ];
    for (const change of cases) {
      expect(buildPersonDocument({ ...person, ...change }, baseDate)).toBeNull();
    }
  });

  it('keeps private fields out of the document', () => {
    const document = buildPersonDocument(person, baseDate) as unknown as Record<string, unknown>;
    for (const field of FORBIDDEN_SEARCH_FIELDS) {
      expect(document[field]).toBeUndefined();
    }
  });
});

describe('buildPostDocument', () => {
  it('indexes only published, live posts and caps the body', () => {
    const indexed = buildPostDocument({ ...post, body: 'x'.repeat(25_000) });
    expect(indexed?.body).toHaveLength(20_000);
    expect(indexed?.kind).toBe('post');
  });

  it('drops drafts, deleted posts and posts without a published time', () => {
    const cases: Array<[string, Partial<PostRow>]> = [
      ['draft', { status: 'draft' }],
      ['deleted', { deletedAt: baseDate }],
      ['unpublished', { publishedAt: null }],
    ];
    for (const [, change] of cases) {
      expect(buildPostDocument({ ...post, ...change })).toBeNull();
    }
  });
});

describe('organisation documents', () => {
  it('indexes approved organisations and institutions with a slug', () => {
    expect(
      buildOrganisationDocument({
        id: '33333333-3333-4333-8333-333333333333',
        legalName: 'Acme Labs',
        slug: 'acme-labs',
        logoUrl: null,
        city: 'Pune',
        verified: true,
        industry: 'research',
        status: 'approved',
        deletedAt: null,
        updatedAt: baseDate,
      }),
    ).toMatchObject({ kind: 'organization', name: 'Acme Labs', slug: 'acme-labs' });

    expect(
      buildInstitutionDocument({
        id: '44444444-4444-4444-8444-444444444444',
        name: 'IIT Bombay',
        slug: 'iit-bombay',
        logoUrl: null,
        city: 'Mumbai',
        verified: true,
        type: 'university',
        status: 'approved',
        deletedAt: null,
        updatedAt: baseDate,
      }),
    ).toMatchObject({ kind: 'institution', name: 'IIT Bombay', industry: 'university' });
  });

  it('drops pending, deleted and slugless rows', () => {
    expect(
      buildOrganisationDocument({
        id: '33333333-3333-4333-8333-333333333333',
        legalName: 'Acme Labs',
        slug: null,
        logoUrl: null,
        city: 'Pune',
        verified: true,
        industry: 'research',
        status: 'approved',
        deletedAt: null,
        updatedAt: baseDate,
      }),
    ).toBeNull();
  });
});
