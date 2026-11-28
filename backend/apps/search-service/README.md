# search-service

Search service: PostgreSQL-backed search query path. The search route is served by profile-service/people, which calls `search/search.service.ts`.

## What is inside

| Name | What it is |
|---|---|
| `search/` | People, post, and organisation search: query, ranking, privacy re-check, and request shape. PostgreSQL (pg_trgm/tsvector) is the search engine. |

_Keep this file current when you add, move or remove files here._
