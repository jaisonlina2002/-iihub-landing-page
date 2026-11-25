# index

The shape of the OpenSearch read model: which documents exist, which fields they hold and which events cause a rebuild.

## What is inside

| Name | What it is |
|---|---|
| `search-documents.ts` | `PersonDocument`, `PostDocument`, `OrganisationDocument` and the pure builders. A builder returns `null` when the row is no longer searchable, which becomes a delete. `FORBIDDEN_SEARCH_FIELDS` is the privacy test's list. |
| `search-indices.ts` | Index names, aliases, analyzers and strict mappings for `people`, `posts` and `organisations`. One versioned index per kind, one alias pointing at it. |
| `search-events.ts` | The subject rule (`i2hub.<service>.<entity>.<verb>.v1`), the entity a subject is about and the id field to read from the payload. |

Tests: `search-documents.spec.ts`, `search-indices.spec.ts` and `search-events.spec.ts`.

## Privacy

Only public fields are in a document. Email, phone, date of birth, resume content, visibility audiences, organisation contact details and rejection reasons are absent, and the tests fail if one appears in a document or a mapping.

The index is a copy, never the authority. The request path re-checks every hit in PostgreSQL before anyone sees it; the privacy rules live in `search/search.service.ts` and `profile-access.ts`.

## Changing a mapping

1. Change the mapping and bump `SEARCH_INDEX_VERSION`.
2. Build the new index from PostgreSQL, replay events, then swap the alias.
3. Drop the old index.

`ensureIndex()` creates a missing index and applies additive mapping updates on start; incompatible mapping changes still need a new index version.

_Keep this file current when you add, move or remove files here._
