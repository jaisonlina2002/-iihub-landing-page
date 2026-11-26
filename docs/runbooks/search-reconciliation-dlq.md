# Search Reconciliation and DLQ Runbook

Use this when search index lag, drift, or DLQ alerts fire.

## Signals

- `i2hub_search_dlq_pending` >= 10: DLQ backlog needs inspection.
- `i2hub_search_index_events_total{outcome="failed"}` rising: indexer writes failing.
- `i2hub_search_reconciliation_total{outcome="failed"}` rising: reconciliation cannot complete.
- Users report missing/stale search results but PostgreSQL has correct data.

## DLQ inspection

1. Check pending rows:

```sql
SELECT id, subject, attempts, error, next_retry_at, last_failed_at
FROM search_index_dlq
WHERE status = 'pending'
ORDER BY next_retry_at ASC, created_at ASC
LIMIT 50;
```

2. Confirm OpenSearch and NATS are healthy. If infra is down, fix infra first; replay after recovery.
3. Replay due rows through worker context (`SearchDlqService.replayDue`). Replay uses normal index path and marks rows `replayed` on success.
4. If a row keeps failing, inspect payload/error, fix mapping/data issue, then replay.

## Reconciliation

- Runs nightly in async worker under advisory lock `72101123`.
- Disable with `SEARCH_RECONCILIATION=off` only for incident mitigation; re-enable after fix.
- Manual run: call `SearchReconciliationService.reconcileAll('manual')` from worker context.

What it fixes:
- Missing OS docs (re-index)
- `searchVersion` drift (re-index)
- Ineligible DB rows still in OS (delete)
- Turned-18 people with stale minor flag (re-index)

## Index rebuild / alias swap

1. Bump `SEARCH_INDEX_VERSION`.
2. Deploy; ensure `*-v2` indexes created.
3. Run `SEARCH_BACKFILL=on` for new version.
4. Verify sample queries and privacy re-check.
5. Swap alias atomically via `OpenSearchClient.swapAlias()` or `_aliases` API.
6. Keep old index for rollback window, then delete.