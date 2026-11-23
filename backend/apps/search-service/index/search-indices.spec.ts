import { FORBIDDEN_SEARCH_FIELDS } from './search-documents';
import {
  SEARCH_INDEX_DEFINITIONS,
  SEARCH_INDEX_KINDS,
  SEARCH_INDEX_VERSION,
  searchAlias,
  searchIndexName,
} from './search-indices';

describe('search index definitions', () => {
  it('names one versioned index and one alias per kind', () => {
    expect(SEARCH_INDEX_KINDS).toEqual(['people', 'posts', 'organisations']);
    expect(searchIndexName('people', 'i2hub')).toBe(`i2hub-people-v${SEARCH_INDEX_VERSION}`);
    expect(searchAlias('people', 'i2hub')).toBe('i2hub-people');
  });

  it.each(SEARCH_INDEX_KINDS)('%s is strict about unknown fields', (kind) => {
    expect(SEARCH_INDEX_DEFINITIONS[kind].mappings.dynamic).toBe('strict');
  });

  it('never maps a private field', () => {
    for (const kind of SEARCH_INDEX_KINDS) {
      const properties = SEARCH_INDEX_DEFINITIONS[kind].mappings.properties as Record<string, unknown>;
      for (const field of FORBIDDEN_SEARCH_FIELDS) {
        expect(Object.keys(properties)).not.toContain(field);
      }
    }
  });

  it('maps the fields the search contract needs', () => {
    const people = SEARCH_INDEX_DEFINITIONS.people.mappings.properties as Record<string, unknown>;
    const posts = SEARCH_INDEX_DEFINITIONS.posts.mappings.properties as Record<string, unknown>;
    const organisations = SEARCH_INDEX_DEFINITIONS.organisations.mappings.properties as Record<string, unknown>;

    expect(Object.keys(people)).toEqual(
      expect.arrayContaining([
        'id', 'fullName', 'username', 'usernameSearch', 'headline', 'location',
        'schools', 'employers', 'personas', 'private', 'minor', 'searchVersion',
      ]),
    );
    expect((people.username as { index?: boolean }).index).toBe(false);
    expect((people.headline as { index?: boolean }).index).toBe(false);
    expect(Object.keys(posts)).toEqual(
      expect.arrayContaining(['id', 'postType', 'title', 'body', 'authorId', 'publishedAt', 'searchVersion']),
    );
    expect(Object.keys(organisations)).toEqual(
      expect.arrayContaining(['id', 'kind', 'name', 'slug', 'city', 'verified', 'searchVersion']),
    );
  });

  it('keeps posts on two shards and one replica, like the capacity plan', () => {
    expect(SEARCH_INDEX_DEFINITIONS.people.settings).toMatchObject({ number_of_shards: 1, number_of_replicas: 1 });
    expect(SEARCH_INDEX_DEFINITIONS.posts.settings).toMatchObject({ number_of_shards: 2, number_of_replicas: 1 });
    expect(SEARCH_INDEX_DEFINITIONS.organisations.settings).toMatchObject({ number_of_shards: 1, number_of_replicas: 1 });
  });
});
