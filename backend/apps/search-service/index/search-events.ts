/**
 * The event subjects the search indexer reads.
 *
 * An event only names the entity that changed; the indexer loads the current
 * row from PostgreSQL and writes that state. This makes delivery order and
 * duplicates harmless: the last write is always a snapshot of the row, not a
 * patch that depends on the events before it.
 *
 * The subject shape is the shared one, `i2hub.<service>.<entity>.<verb>.v<N>`.
 * The service part is deliberately ignored: `identity.user.updated.v1` and
 * `profile.profile.updated.v1` both mean "rebuild this person".
 */

export type SearchEntity = 'person' | 'post' | 'organization' | 'institution';

const SUBJECT = /^i2hub\.([a-z][a-z0-9_-]*)\.([a-z][a-z0-9_-]*)\.([a-z][a-z0-9_-]*)\.v(\d+)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A breaking payload change gets a new subject version and a reviewed mapping. */
export const SEARCH_EVENT_VERSION = 1;

const ENTITY_TOKENS: Readonly<Record<string, SearchEntity>> = {
  user: 'person',
  account: 'person',
  profile: 'person',
  person: 'person',
  post: 'post',
  organization: 'organization',
  organisation: 'organization',
  org: 'organization',
  institution: 'institution',
  college: 'institution',
};

const ID_KEYS: Readonly<Record<SearchEntity, readonly string[]>> = {
  person: ['userId', 'accountId', 'personId', 'id'],
  post: ['postId', 'id'],
  organization: ['organizationId', 'organisationId', 'orgId', 'id'],
  institution: ['institutionId', 'id'],
};

/** The entity a subject is about, or null when search does not index it. */
export function searchEntityForSubject(subject: string): SearchEntity | null {
  const match = SUBJECT.exec(subject);
  if (!match) return null;
  if (Number(match[4]) !== SEARCH_EVENT_VERSION) return null;
  return ENTITY_TOKENS[match[2]!] ?? null;
}

/**
 * Reads the entity id from a payload. Emitters use the field that names their
 * entity (`postId`, `userId`, ...), with `id` as the fallback. A payload with
 * no usable id is ignored and acknowledged: rewriting it would not help.
 */
export function entityIdFromPayload(entity: SearchEntity, payload: unknown): string | null {
  if (payload === null || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  for (const key of ID_KEYS[entity]) {
    const value = record[key];
    if (typeof value === 'string' && UUID.test(value)) return value.toLowerCase();
  }
  return null;
}

/** A connection or block is read live, never indexed; this says so explicitly. */
export function isSearchEventSubject(subject: string): boolean {
  return searchEntityForSubject(subject) !== null;
}
