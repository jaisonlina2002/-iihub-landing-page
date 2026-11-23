import { entityIdFromPayload, isSearchEventSubject, searchEntityForSubject } from './search-events';

const id = '11111111-1111-4111-8111-111111111111';

describe('search event subjects', () => {
  it.each([
    ['i2hub.identity.user.updated.v1', 'person'],
    ['i2hub.identity.account.deleted.v1', 'person'],
    ['i2hub.profile.profile.updated.v1', 'person'],
    ['i2hub.user.user.update.v1', 'person'],
    ['i2hub.user.user.deletion.v1', 'person'],
    ['i2hub.account.account.update.v1', 'person'],
    ['i2hub.post.post.published.v1', 'post'],
    ['i2hub.post.post.deleted.v1', 'post'],
    ['i2hub.post.post.draft.v1', 'post'],
    ['i2hub.post.post.delete.v1', 'post'],
    ['i2hub.organization.organization.updated.v1', 'organization'],
    ['i2hub.organization.organization.update.v1', 'organization'],
    ['i2hub.organization.institution.updated.v1', 'institution'],
    ['i2hub.institution.institution.update.v1', 'institution'],
  ])('maps %s to %s', (subject, expected) => {
    expect(searchEntityForSubject(subject)).toBe(expected);
    expect(isSearchEventSubject(subject)).toBe(true);
  });

  it.each([
    'i2hub.relationship.connection.accepted.v1',
    'i2hub.post.post.published.v2',
    'i2hub.post.published.v1',
    'post.published',
    'i2hub.Post.post.published.v1',
  ])('ignores %s', (subject) => {
    expect(searchEntityForSubject(subject)).toBeNull();
    expect(isSearchEventSubject(subject)).toBe(false);
  });
});

describe('search event payload ids', () => {
  it.each([
    ['person', { userId: id }],
    ['person', { accountId: id }],
    ['post', { postId: id }],
    ['organization', { organizationId: id }],
    ['institution', { institutionId: id }],
    ['post', { id }],
  ] as const)('reads the id for %s from %o', (entity, payload) => {
    expect(entityIdFromPayload(entity, payload)).toBe(id);
  });

  it('normalises the id to lower case', () => {
    expect(entityIdFromPayload('person', { userId: id.toUpperCase() })).toBe(id);
  });

  it.each([
    ['missing', {}],
    ['not a uuid', { userId: 'not-an-id' }],
    ['not a string', { userId: 42 }],
    ['null payload', null],
    ['array payload', []],
  ])('returns null for a %s id', (_name, payload) => {
    expect(entityIdFromPayload('person', payload)).toBeNull();
  });
});
