# Search Ops

Operational reference for PostgreSQL-backed search.

## Components

- **Search API** (`backend/apps/search-service/search/search.service.ts`): serves suggest/search over PostgreSQL pg_trgm/tsvector with Redis best-effort cache (45s) and mandatory PostgreSQL privacy re-check.
- **DLQ table**: `search_index_dlq` is retained for historical records/rollback safety. Dropping it is a separate migration after the rollback window. No active OpenSearch indexer/reconciliation workers run.

## Metrics / alerts

- `i2hub_search_requests_total{kind,outcome}` - request volume and outcome.
- `i2hub_search_duration_seconds{kind,outcome}` - latency histogram.
- `i2hub_search_dlq_events_total{outcome="queued|replayed|failed"}` and `i2hub_search_dlq_pending` - retained DLQ gauges/counters; should remain quiet/zero in PostgreSQL-only mode.

## Smoke checks after deploy

Run each twice and report status code + timing:

1. `GET /api/search/suggest?q=test`
2. `GET /api/search?q=project&kind=posts&limit=5`
3. `GET /api/search?q=job&kind=posts&limit=5`
4. `GET /api/search?q=idea&kind=posts&limit=5`
5. `GET /api/search?q=test&kind=people&limit=5`
6. GraphQL approved persisted hash `SearchCatalog` `3ece1c957e2b4a1d16736bcfc144739be0f806ef19265fd229a7e6a0ce626c4a` returns 200
7. GraphQL unknown zero hash returns 400

## Rollback

Redeploy the previous `development` commit. Keep OpenSearch backup until rollback window closes.
