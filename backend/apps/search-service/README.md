# search-service

Search service: the query, the request shape, and the OpenSearch read model. Today the search route is served by profile-service/people, which calls `search/search.service.ts`; the indexer in `indexer/` runs in the `async` container.

## What is inside

| Name | What it is |
|---|---|
| `search/` | People search: the query, ranking and the request shape. OpenSearch is the primary path; PostgreSQL (pg_trgm) is the fallback. |
| `index/` | Document shapes, strict index mappings and the event subjects that rebuild a document. |
| `indexer/` | The worker that consumes outbox events from NATS and writes the OpenSearch read model. |


_Keep this file current when you add, move or remove files here._
