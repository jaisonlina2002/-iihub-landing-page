# search

People search: the query, ranking and the request shape.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `search.service.ts` | Search logic. OpenSearch is primary; PostgreSQL pg_trgm is fallback on unavailable/slow (~300ms) with circuit breaker. Redis caches pre-privacy results for 45s keyed by hash(normalised query + viewer bucket + kind/filters/cursor/limit); privacy re-check still runs on cached results. |
| `search-privacy.service.ts` | PostgreSQL privacy re-check before returning results (suspended/deleted/blocked, profileView, DOB minor rule, post visibility). |
| `search.service.spec.ts` | Unit tests for query rules, limits, cursor, cache/fallback behavior. |
| `search-privacy.integration.spec.ts` | Real-DB integration tests for privacy re-check rules. |


## Auth note

Search endpoints use optional auth. A missing token is treated as signed out. An expired or invalid token returns `401` (not anonymous results); the web client should refresh the session and retry.

_Keep this file current when you add, move or remove files here._
