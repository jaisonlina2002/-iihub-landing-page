# search

People search: the query, ranking and the request shape.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `search.service.ts` | Search logic. OpenSearch is primary; PostgreSQL pg_trgm is fallback. Supports people/posts/orgs, cursor paging (max 20), suggest (~8, min 2 chars), signed-in/signed-out query rules (minors name-only, never signed-out), and name+username-only matching for private profiles. |
| `search.service.spec.ts` | Unit tests for query rules, limits, cursor, and fallback behavior. |


## Auth note

Search endpoints use optional auth. A missing token is treated as signed out. An expired or invalid token returns `401` (not anonymous results); the web client should refresh the session and retry.

_Keep this file current when you add, move or remove files here._
