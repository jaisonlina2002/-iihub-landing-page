# search

Search plans and the measurement of today's search. Current decisions: OpenSearch with PostgreSQL as the fallback, Redis for the cache, REST endpoints, indexing through the outbox → NATS → `async`.

> **Note (2026-11-28):** The 1M synthetic benchmark setup and scripts (`pg-search-benchmark.yml`, `search-benchmark*`) were removed. Search speed is watched on staging and production instead.

## What is inside

| Name | What it is |
|---|---|
| `postgres-search-behaviour.md` | Current PostgreSQL/OpenSearch search behaviour: baseline/count capture, query path, relevance caveats, rollout recommendation, and final decision status. |
| `search-production-plan.md` | The current plan: decisions, architecture, privacy, release steps, metrics and the Step 1 baseline. |
| `search-read-model.md` | Phase 1: document shapes, strict mappings, event subjects, the indexer in `async`, privacy and failure rules. |
| `search-ops.md` | Release 1 ops: DLQ inspect/replay, reconciliation, metrics/alerts, and versioned index alias swap. |
| `release1-baseline.md` | Release 1 benchmark baseline (seeded separate DB), EXPLAIN/memory findings, go/no-go. |
| `search-platform-final-architecture.md` | The 12 Nov engine study. Superseded on engine and cache (banner at the top); its directory, index and privacy research still applies. |


_Keep this file current when you add, move or remove files here._
