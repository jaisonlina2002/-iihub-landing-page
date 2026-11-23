# indexer

The worker that keeps the OpenSearch read model in step with PostgreSQL.

## What is inside

| Name | What it is |
|---|---|
| `search-index.service.ts` | `SearchIndexService`: turns "this entity changed" events into index writes. It loads the current row from PostgreSQL, builds the document, and sends one bulk request per batch. Deleted/suspended/unpublished rows become deletes; private/minor profiles are indexed as card-only documents. On start it also applies safe OpenSearch cluster settings and internal index templates. |
| `search-backfill.service.ts` | `SearchBackfillService`: initial keyset backfill from PostgreSQL through the same document builders. Runs in worker role when `SEARCH_BACKFILL=on`; idempotent via external_gte versioning. |
| `search-indexer.worker.ts` | `SearchIndexerWorker`: a durable JetStream consumer in the `async` container. Batches up to 100 events, acknowledges only after the bulk write succeeds, retries with `nak`, and sends final failures to DLQ. |
| `search-dlq.service.ts` | `SearchDlqService`: stores failed index events in `search_index_dlq` for inspect/replay, with retry backoff and pending gauge/alert threshold. |
| `search-reconciliation.service.ts` | `SearchReconciliationService`: nightly DB keyset reconciliation under advisory lock; compares searchVersion, re-indexes drift, deletes ineligible docs, re-indexes turned-18 people; logs counts, no `count(*)`. |
| `search-index.module.ts` | Registers indexer, backfill, DLQ, and reconciliation services. |

Tests: `search-index.service.spec.ts`, `search-backfill.service.spec.ts`, and `search-indexer.worker.spec.ts`.

## When it runs

Only in the worker role (`APP_ROLE=worker`), and only when both `OPENSEARCH_URL` and `NATS_URL` are set. `SEARCH_INDEXER=off` switches it off explicitly; tests never start it.

The consumer is `search-indexer` on the `I2HUB_EVENTS` stream with filter `i2hub.>`. Unknown entities (connections, blocks) are acknowledged and ignored: those rules are read live at request time.

## Failure behaviour

- The outbox dispatcher publishes events; the indexer never writes inside a request.
- A failed bulk write is redelivered after 5 s, up to 5 deliveries.
- After the last delivery the event is stored in `search_index_dlq` (id/subject/payload/error/attempts/next retry) and acked; if DLQ write fails, it is nak'd for retry.
- DLQ replay uses `SearchDlqService.replayDue(...)` with retry backoff; alert when pending DLQ >= threshold.
- Nightly reconciliation (async, advisory lock) keyset-scans DB, compares `searchVersion`, re-indexes drift, deletes ineligible docs, re-indexes turned-18 people, logs counts.
- The index can lag; search keeps answering from OpenSearch or PostgreSQL. Lag, DLQ, and reconciliation are metrics on the internal port.

## Backfill / Rebuild

Set `SEARCH_BACKFILL=on` in the worker role to run the initial keyset backfill at startup. It walks PostgreSQL in batches through the same document builders and bulk-writes idempotently. `SearchReconciliationService` runs nightly in async (advisory lock) to compare DB vs OpenSearch and fix drift/ineligible/turned-18 cases. For index version rebuilds, create `*-vN+1`, backfill, then swap alias atomically.

_Keep this file current when you add, move or remove files here._
