# Search DLQ Table (Retained)

OpenSearch indexer/reconciliation workers were removed with PostgreSQL-only search. The `search_index_dlq` table is **retained** for historical records and rollback safety; dropping it is a separate migration after the rollback window.

## Inspect

```sql
SELECT id, subject, attempts, error, next_retry_at, last_failed_at, replayed_at
FROM search_index_dlq
ORDER BY created_at DESC
LIMIT 50;
```

## Expected state

- No new rows should be written in PostgreSQL-only mode.
- `i2hub_search_dlq_pending` should remain 0.

## If rows appear unexpectedly

Treat as a regression: confirm no removed OpenSearch/indexer code path is running, inspect row payload/error, and escalate before dropping data.