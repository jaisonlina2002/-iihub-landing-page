# indexer

The worker that keeps the OpenSearch read model in step with PostgreSQL.

## What is inside

| Name | What it is |
|---|---|
| `search-index.service.ts` | `SearchIndexService`: turns "this entity changed" events into index writes. It loads the current row from PostgreSQL, builds the document, and sends one bulk request per batch. A row that is now private, deleted, suspended or unpublished becomes a delete. |
| `search-indexer.worker.ts` | `SearchIndexerWorker`: a durable JetStream consumer in the `async` container. Batches up to 100 events, acknowledges only after the bulk write succeeds, retries with `nak`, and terminates an event after five failed deliveries. |
| `search-index.module.ts` | Registers the service and the worker. |

Tests: `search-index.service.spec.ts` and `search-indexer.worker.spec.ts`.

## When it runs

Only in the worker role (`APP_ROLE=worker`), and only when both `OPENSEARCH_URL` and `NATS_URL` are set. `SEARCH_INDEXER=off` switches it off explicitly; tests never start it.

The consumer is `search-indexer` on the `I2HUB_EVENTS` stream with filter `i2hub.>`. Unknown entities (connections, blocks) are acknowledged and ignored: those rules are read live at request time.

## Failure behaviour

- The outbox dispatcher publishes events; the indexer never writes inside a request.
- A failed bulk write is redelivered after 5 s, up to 5 deliveries.
- After the last delivery the event is terminated and logged with its subject (never a user id).
- The index can lag; search keeps answering from OpenSearch or PostgreSQL. Lag and failures are metrics on the internal port.

## Rebuild

The state-based design makes a rebuild simple: walk PostgreSQL in keyset pages and call the same document builders, then replay events that arrived during the walk and swap the alias. A full rebuild job is the next step, not part of this skeleton.

_Keep this file current when you add, move or remove files here._
