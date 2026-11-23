# Search Ops (Release 1)

Operational reference for search indexing, DLQ, reconciliation, and index rebuilds.

## Components

- **Indexer worker** (`APP_ROLE=worker`): consumes NATS JetStream `i2hub.>` events, bulk-writes OpenSearch. Requires `OPENSEARCH_URL` and `NATS_URL`.
- **DLQ**: failed index events after `SEARCH_INDEXER_MAX_DELIVER` attempts are stored in `search_index_dlq`.
- **Reconciliation**: nightly DB keyset scan compares DB rows to OpenSearch docs and fixes drift.
- **Backfill**: one-time per index version when `SEARCH_BACKFILL=on`.

## DLQ

Table: `search_index_dlq`

| Field | Purpose |
|---|---|
| `id` | DLQ record id |
| `subject` | Event subject |
| `payload` | Event envelope JSON |
| `error` | Last error |
| `attempts` | Delivery/replay attempts |
| `status` | `pending`, `replayed`, `failed` |
| `next_retry_at` | Backoff time for replay |
| `first_failed_at`, `last_failed_at`, `replayed_at` | Timestamps |

### Inspect

```sql
SELECT id, subject, attempts, status, error, next_retry_at, created_at
FROM search_index_dlq
WHERE status = 'pending'
ORDER BY next_retry_at ASC, created_at ASC
LIMIT 50;
```

### Replay

Use `SearchDlqService.replayDue(applyBatch, limit)` from worker context. Replay applies the stored event envelope through the normal index path and marks rows replayed on success. Failures update error/attempts and set next retry with backoff.

### Metrics / alerts

- `i2hub_search_dlq_events_total{outcome="queued|replayed|failed"}`
- `i2hub_search_dlq_pending` - alert when >= 10 (default threshold, tune by environment).

## Reconciliation

- Runs in worker role when OpenSearch is enabled; `SEARCH_RECONCILIATION=off` disables.
- Nightly interval, startup delay, advisory lock `72101123` prevents concurrent runs.
- Keyset scans DB by id (no `count(*)`), batch `mget` from OpenSearch alias.
- Re-indexes when OS doc missing, `searchVersion` differs, or person `minor/private` drift (turned-18 case).
- Deletes OS docs when DB row is ineligible.
- Logs counts per entity; metrics: `i2hub_search_reconciliation_total{outcome="reindexed|deleted|checked|failed"}`.

## Versioned indexes and alias swap

Aliases: `i2hub-people`, `i2hub-posts`, `i2hub-organisations`. Each points to a versioned index like `i2hub-people-v1`.

### Build/swap procedure for v2

1. Bump `SEARCH_INDEX_VERSION` in `backend/apps/search-service/index/search-indices.ts`.
2. Deploy worker with new code. `ensureIndices()` creates `*-v2` indexes. On every worker start it also points the alias at the current versioned index: if the alias still lists older indexes (or was left with two write indexes by a failed swap), it removes it from all of them and adds it to the current index as the write index in one atomic request.
3. Run backfill against v2 by setting `SEARCH_BACKFILL=on` for the new version (backfill marker is versioned: `search:backfill:done:v2`).
4. Verify v2 doc counts/sample queries and privacy re-check behavior.

5. The swap is automatic; the call below is the manual fallback if the worker cannot reach the engine (for example after a failed swap that left two write indexes):

```json
POST /_aliases
{
  "actions": [
    { "remove": { "index": "i2hub-people-v1", "alias": "i2hub-people" } },
    { "add": { "index": "i2hub-people-v2", "alias": "i2hub-people", "is_write_index": true } }
  ]
}
```

6. Keep v1 for rollback window; drop after verification.

`OpenSearchClient.swapAlias()` performs the atomic swap for one alias.