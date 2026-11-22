import {
  FORBIDDEN_SEARCH_FIELDS,
  MAX_LIST_VALUES,
  cleanList,
  buildInstitutionDocument,
  buildOrganisationDocument,
  buildPersonDocument,
  buildPostDocument,
  type InstitutionRow,
  type OrganisationRow,
  type PersonRow,
  type PostRow,
} from './search-documents';

const updatedAt = new Date('2026-11-22T10:00:00.000Z');

const person: PersonRow = {
  id: '11111111-1111-4111-8111-111111111111',
  fullName: 'Asha Rao',
  username: 'asha.rao',
  avatarUrl: 'https://media.example/asha.webp',
  location: 'Pune',
  accountRole: ['student', 'founder'],
  skills: ['TypeScript', 'design'],
  verificationBadge: true,
  accountType: 'individual',
  accountState: 'active',
  visibility: 'public',
  allowAlertMatching: true,
  deletedAt: null,
  updatedAt,
  schools: ['IIT Bombay'],
  employers: ['Acme Labs'],
};

const post: PostRow = {
  id: '22222222-2222-4222-8222-222222222222',
  postType: 'ug_stem_project',
  title: 'A small compiler',
  body: 'Built with TypeScript.',
  accountType: 'individual',
  accountId: person.id,
  status: 'published',
  deletedAt: null,
  publishedAt: new Date('2026-11-21T09:00:00.000Z'),
  updatedAt,
  author: { id: person.id, fullName: person.fullName, username: person.username, avatarUrl: person.avatarUrl },
};

const organisation: OrganisationRow = {
  id: '33333333-3333-4333-8333-333333333333',
  legalName: 'Acme Labs',
  slug: 'acme-labs',
  logoUrl: null,
  city: 'Pune',
  verified: true,
  industry: 'Software',
  status: 'approved',
  deletedAt: null,
  updatedAt,
};

const institution: InstitutionRow = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'IIT Bombay',
  slug: 'iit-bombay',
  logoUrl: null,
  city: 'Mumbai',
  verified: true,
  type: 'college',
  status: 'approved',
  deletedAt: null,
  updatedAt,
};

describe('search document builders', () => {
  it('builds a person from public fields only', () => {
    const document = buildPersonDocument(person);

    expect(document).toEqual({
      kind: 'person',
      id: person.id,
      fullName: 'Asha Rao',
      username: 'asha.rao',
      avatarUrl: person.avatarUrl,
      location: 'Pune',
      personas: ['student', 'founder'],
      schools: ['IIT Bombay'],
      employers: ['Acme Labs'],
      skills: ['TypeScript', 'design'],
      verified: true,
      searchVersion: updatedAt.getTime(),
      updatedAt: updatedAt.toISOString(),
    });
    expect(Object.keys(document!)).not.toEqual(expect.arrayContaining([...FORBIDDEN_SEARCH_FIELDS]));
    for (const field of FORBIDDEN_SEARCH_FIELDS) expect(Object.keys(document!)).not.toContain(field);
  });

  it.each([
    ['deleted', { deletedAt: new Date() }],
    ['private', { visibility: 'private' }],
    ['suspended', { accountState: 'suspended' }],
    ['not an individual', { accountType: 'organization' }],
    ['alert matching off', { allowAlertMatching: false }],
  ])('leaves a %s person out of the index', (_name, change) => {
    expect(buildPersonDocument({ ...person, ...change })).toBeNull();
  });

  it('builds a published post with the author fields the result needs', () => {
    const document = buildPostDocument(post);

    expect(document).toMatchObject({
      kind: 'post',
      id: post.id,
      postType: 'ug_stem_project',
      title: 'A small compiler',
      authorId: person.id,
      authorName: 'Asha Rao',
      authorUsername: 'asha.rao',
      publishedAt: '2026-11-21T09:00:00.000Z',
      searchVersion: updatedAt.getTime(),
    });
  });

  it.each([
    ['draft', { status: 'draft' }],
    ['deleted', { deletedAt: new Date() }],
    ['unpublished', { publishedAt: null }],
  ])('leaves a %s post out of the index', (_name, change) => {
    expect(buildPostDocument({ ...post, ...change })).toBeNull();
  });

  it('caps a very large post body', () => {
    const document = buildPostDocument({ ...post, body: 'x'.repeat(25_000) });
    expect(document!.body).toHaveLength(20_000);
  });

  it('builds approved organisations and institutions only', () => {
    expect(buildOrganisationDocument(organisation)).toMatchObject({
      kind: 'organization',
      id: organisation.id,
      name: 'Acme Labs',
      slug: 'acme-labs',
      industry: 'Software',
    });
    expect(buildInstitutionDocument(institution)).toMatchObject({
      kind: 'institution',
      id: institution.id,
      name: 'IIT Bombay',
      industry: 'college',
    });

    expect(buildOrganisationDocument({ ...organisation, status: 'pending_approval' })).toBeNull();
    expect(buildOrganisationDocument({ ...organisation, slug: null })).toBeNull();
    expect(buildOrganisationDocument({ ...organisation, deletedAt: new Date() })).toBeNull();
    expect(buildInstitutionDocument({ ...institution, status: 'suspended' })).toBeNull();
    expect(buildInstitutionDocument({ ...institution, deletedAt: new Date() })).toBeNull();
  });

  it('cleans names: trimmed, deduplicated by case and capped', () => {
    const values = ['  Acme  Labs ', 'acme labs', '', 'Pune'];
    expect(cleanList(values)).toEqual(['Acme Labs', 'Pune']);

    const many = Array.from({ length: MAX_LIST_VALUES + 5 }, (_, index) => `School ${index}`);
    expect(cleanList(many)).toHaveLength(MAX_LIST_VALUES);
  });
});
