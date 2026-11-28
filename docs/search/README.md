# search

Search documentation. Current decision: PostgreSQL (pg_trgm/tsvector) is the only search engine. Redis is a best-effort 45s cache for pre-privacy results; privacy re-check runs in PostgreSQL before returning results. The `search_index_dlq` table is retained for now; dropping it is a separate migration.

## What is inside

| Name | What it is |
|---|---|
| `postgres-search-behaviour.md` | Current PostgreSQL search behaviour: baseline/count capture, query path, relevance caveats, rollout recommendation, and decision status. |
| `search-ops.md` | PostgreSQL search ops: metrics/alerts, smoke checks, rollback, and retained DLQ table notes. |
| `opensearch-switch-off-runbook.md` | Historical: OpenSearch switch-off procedure (completed by OpenSearch removal). |
| `search-production-plan.md` | Historical plan; see decision banner and postgres-search-behaviour for current state. |
| `search-read-model.md` | Historical OpenSearch read-model design. |
| `release1-baseline.md` | Historical Release 1 benchmark baseline. |
| `search-platform-final-architecture.md` | Historical 12 Nov engine study. |
| `search-engine-architecture-discovery.md` | Historical discovery. |
| `search-platform-discovery.md` | Historical discovery. |
