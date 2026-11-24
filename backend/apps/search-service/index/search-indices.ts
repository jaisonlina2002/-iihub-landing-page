/**
 * Index names, aliases and mappings for the OpenSearch read model.
 *
 * One index per kind and one alias pointing at it. A rebuild builds
 * `<prefix>-<kind>-v<N>` next to the old index and swaps the alias, so no
 * request ever sees a half-built index. Mappings are strict: an unexpected
 * field fails the write instead of silently growing the index.
 */

export const SEARCH_INDEX_KINDS = ['people', 'posts', 'organisations'] as const;
export type SearchIndexKind = (typeof SEARCH_INDEX_KINDS)[number];

/** Bump when a mapping changes; the new index is built and the alias swapped. */
export const SEARCH_INDEX_VERSION = 2;

export interface SearchIndexDefinition {
  settings: Record<string, unknown>;
  mappings: Record<string, unknown>;
}

export function searchIndexName(kind: SearchIndexKind, prefix: string): string {
  return `${prefix}-${kind}-v${SEARCH_INDEX_VERSION}`;
}

export function searchAlias(kind: SearchIndexKind, prefix: string): string {
  return `${prefix}-${kind}`;
}

function commonSettings(replicas: number): Record<string, unknown> {
  return {
    number_of_replicas: replicas,
    refresh_interval: '1s',
    max_result_window: 10_000,
    analysis: {
      filter: {
        i2hub_edge_ngram: {
          type: 'edge_ngram',
          min_gram: 2,
          max_gram: 15,
        },
        i2hub_english_stem: {
          type: 'stemmer',
          language: 'english',
        },
      },
      analyzer: {
        i2hub_text: {
          type: 'custom',
          tokenizer: 'standard',
          filter: ['lowercase', 'asciifolding', 'i2hub_english_stem'],
        },
        i2hub_prefix: {
          type: 'custom',
          tokenizer: 'standard',
          filter: ['lowercase', 'asciifolding', 'i2hub_edge_ngram'],
        },
        i2hub_prefix_search: {
          type: 'custom',
          tokenizer: 'standard',
          filter: ['lowercase', 'asciifolding'],
        },
      },
      normalizer: {
        i2hub_keyword: {
          type: 'custom',
          filter: ['lowercase', 'asciifolding'],
        },
      },
    },
  };
}

const KEYWORD = { type: 'keyword', normalizer: 'i2hub_keyword', ignore_above: 256 } as const;
const SEARCHABLE_TEXT = {
  type: 'text',
  analyzer: 'i2hub_text',
  fields: { keyword: KEYWORD },
} as const;
const TYPEAHEAD = {
  type: 'search_as_you_type',
  analyzer: 'i2hub_text',
  max_shingle_size: 3,
} as const;

export function buildSearchIndexDefinitions(replicas: number): Record<SearchIndexKind, SearchIndexDefinition> {
  const people: SearchIndexDefinition = {
    settings: { ...commonSettings(replicas), number_of_shards: 1 },
    mappings: {
      dynamic: 'strict',
      properties: {
        kind: { type: 'keyword' },
        id: { type: 'keyword' },
        fullName: {
          type: 'keyword',
          normalizer: 'i2hub_keyword',
          fields: {
            text: TYPEAHEAD,
            prefix: { type: 'text', analyzer: 'i2hub_prefix', search_analyzer: 'i2hub_prefix_search' },
          },
        },
        // Display handle only. Searchable handle goes in usernameSearch for non-minors.
        username: { type: 'keyword', index: false },
        usernameSearch: {
          type: 'keyword',
          normalizer: 'i2hub_keyword',
          fields: {
            text: TYPEAHEAD,
            prefix: { type: 'text', analyzer: 'i2hub_prefix', search_analyzer: 'i2hub_prefix_search' },
          },
        },
        avatarUrl: { type: 'keyword', index: false },
        headline: { type: 'keyword', index: false },
        location: SEARCHABLE_TEXT,
        personas: { type: 'keyword' },
        schools: SEARCHABLE_TEXT,
        employers: SEARCHABLE_TEXT,
        skills: SEARCHABLE_TEXT,
        verified: { type: 'boolean' },
        private: { type: 'boolean' },
        minor: { type: 'boolean' },
        searchVersion: { type: 'long' },
        updatedAt: { type: 'date' },
      },
    },
  };

  const posts: SearchIndexDefinition = {
    // Posts are the only index expected to reach millions of documents; two
    // shards keep a single shard below a comfortable size at that count.
    settings: { ...commonSettings(replicas), number_of_shards: 2 },
    mappings: {
      dynamic: 'strict',
      properties: {
        kind: { type: 'keyword' },
        id: { type: 'keyword' },
        postType: { type: 'keyword' },
        title: {
          type: 'text',
          analyzer: 'i2hub_text',
          fields: {
            keyword: KEYWORD,
            prefix: { type: 'text', analyzer: 'i2hub_prefix', search_analyzer: 'i2hub_prefix_search' },
          },
        },
        body: { type: 'text', analyzer: 'i2hub_text' },
        accountType: { type: 'keyword' },
        accountId: { type: 'keyword' },
        authorId: { type: 'keyword' },
        authorName: SEARCHABLE_TEXT,
        authorUsername: { type: 'keyword', normalizer: 'i2hub_keyword' },
        authorAvatarUrl: { type: 'keyword', index: false },
        publishedAt: { type: 'date' },
        searchVersion: { type: 'long' },
        updatedAt: { type: 'date' },
      },
    },
  };

  const organisations: SearchIndexDefinition = {
    settings: { ...commonSettings(replicas), number_of_shards: 1 },
    mappings: {
      dynamic: 'strict',
      properties: {
        kind: { type: 'keyword' },
        id: { type: 'keyword' },
        name: {
          type: 'keyword',
          normalizer: 'i2hub_keyword',
          fields: {
            text: TYPEAHEAD,
            prefix: { type: 'text', analyzer: 'i2hub_prefix', search_analyzer: 'i2hub_prefix_search' },
          },
        },
        slug: { type: 'keyword' },
        logoUrl: { type: 'keyword', index: false },
        city: SEARCHABLE_TEXT,
        verified: { type: 'boolean' },
        industry: { type: 'keyword', normalizer: 'i2hub_keyword' },
        searchVersion: { type: 'long' },
        updatedAt: { type: 'date' },
      },
    },
  };

  return { people, posts, organisations };
}

export const SEARCH_INDEX_DEFINITIONS: Record<SearchIndexKind, SearchIndexDefinition> = buildSearchIndexDefinitions(1);
