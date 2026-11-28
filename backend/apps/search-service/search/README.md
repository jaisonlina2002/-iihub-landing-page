# search

People, post, and organisation search: the query, ranking, and request shape.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `search.service.ts` | Search logic backed by PostgreSQL pg_trgm/tsvector. Redis caches pre-privacy results for 45s keyed by hash(normalised query + viewer bucket + kind/filters/cursor/limit); privacy re-check still runs on cached results. |
| `search-privacy.service.ts` | PostgreSQL privacy re-check before returning results (suspended/deleted/blocked, profileView, DOB minor rule, post visibility). |
| `search.service.spec.ts` | Unit tests for query rules, limits, cursor, and cache behavior. |
| `search-privacy.integration.spec.ts` | Real-DB integration tests for privacy re-check rules. |
| `pg-search.integration.spec.ts` | Real-DB integration tests for PostgreSQL search behavior. |

## Auth note

Search endpoints use optional auth. A missing token is treated as signed out. An expired or invalid token returns `401` (not anonymous results); the web client should refresh the session and retry.

_Keep this file current when you add, move or remove files here._
