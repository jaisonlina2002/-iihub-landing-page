# search

The OpenSearch client and its settings. The engine holds a copy of the public searchable data; PostgreSQL stays the source of truth and the fallback.

## What is inside

| Name | What it is |
|---|---|
| `opensearch.config.ts` | `openSearchConfig()`: reads `OPENSEARCH_*` once at start-up and returns `null` when the engine is off. Validates URLs, credentials, timeouts, the circuit settings and the index prefix. |
| `opensearch.client.ts` | `OpenSearchClient`: a small HTTP client for health, cluster/index settings, index creation, additive mapping updates, alias creation and versioned alias moves, search, and bulk writes, with `external_gte` versioning and a circuit breaker. It never logs a document, a password or a query. |
| `search.module.ts` | Global Nest module that provides the one client per process. |

Tests: `opensearch.config.spec.ts` and `opensearch.client.spec.ts`.

## Settings

| Name | Default | Meaning |
|---|---|---|
| `OPENSEARCH_URL` | unset | Base URL. Unset = the engine is off and search uses PostgreSQL. |
| `OPENSEARCH_USERNAME`, `OPENSEARCH_PASSWORD` | unset | Basic auth. Set both or neither. |
| `OPENSEARCH_INDEX_PREFIX` | `i2hub` | First part of every index and alias name. |
| `OPENSEARCH_TIMEOUT_MS` | `2000` | Reads and health checks. |
| `OPENSEARCH_BULK_TIMEOUT_MS` | `10000` | Bulk writes. |
| `OPENSEARCH_FAILURE_THRESHOLD` | `5` | Consecutive transport failures before the circuit opens. |
| `OPENSEARCH_COOLDOWN_MS` | `30000` | How long an open circuit refuses calls. |
| `OPENSEARCH_TLS_INSECURE` | `false` | Skip certificate verification. Staging's demo certificate needs this; production must not. |
| `OPENSEARCH_CA_PATH` | unset | PEM file for a private CA. |
| `OPENSEARCH_REPLICAS` | `1` | Replica count for each search index and internal/plugin index templates. Single-node staging uses `0`. |

The client is private: OpenSearch has no published port on staging and no gateway route. Only `core` and `async` join `search-net`.

_Keep this file current when you add, move or remove files here._
