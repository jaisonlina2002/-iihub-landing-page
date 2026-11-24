# metrics

Search counts and timings for Prometheus, served on a separate internal listener. No query text, user ids or result rows are recorded.

## What is inside

| Name | What it is |
|---|---|
| `search-metrics.service.ts` | `SearchMetricsService`: `measure()` records one search (surface, outcome, seconds). `searchOutcome()` maps an error to a bounded label. |
| `metrics.module.ts` | Global Nest module that provides the one registry per process. |
| `metrics.server.ts` | `GET /metrics` on its own port (`METRICS_PORT`, off when unset), plus the port/host validation. |

Tests: 2 files next to the code they test (`*.spec.ts`).

## The metrics

| Metric | Type | Labels |
|---|---|---|
| `i2hub_search_requests_total` | counter | `kind`, `outcome` |
| `i2hub_search_duration_seconds` | histogram | `kind`, `outcome` |
| `i2hub_search_fallback_total` | counter | `kind` (`suggest`, `people`, `posts`, `orgs`) |
| `i2hub_search_index_events_total` | counter | `outcome` (`indexed`, `deleted`, `ignored`, `failed`) |
| `i2hub_search_index_lag_seconds` | gauge | none; age of the newest event in the last indexed batch |
| `i2hub_search_dlq_events_total` | counter | `outcome` (`queued`, `replayed`, `failed`) |
| `i2hub_search_dlq_pending` | gauge | none; pending DLQ events, alert when above threshold |
| `i2hub_search_reconciliation_total` | counter | `outcome` (`reindexed`, `deleted`, `checked`, `failed`) |

- `kind`: `suggest`, `people`, `posts`, `orgs`.
- `outcome`: `ok`, `zero`, `invalid`, `rate_limited`, `error`. Only `error` belongs in the error-rate alert.
- Duration buckets sit around the targets: typeahead 100 ms, full search 250 ms.
- Indexer labels come from a fixed list too. No entity id, event payload or document is recorded.

Labels come from fixed lists. A query string, user id, cursor or row value in a label is a privacy bug and a cardinality bug; the unit tests fail if one appears.

## Running it

```bash
# staging sets METRICS_PORT=9464 in infra/compose/docker-compose.hostinger.yml
METRICS_PORT=9464 npm run start:dev
curl -s localhost:9464/metrics | head
```

The listener is not on the API port, is not published on the host and has no APISIX route. Do not add one.


_Keep this file current when you add, move or remove files here._
