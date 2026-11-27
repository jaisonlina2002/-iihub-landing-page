# OpenSearch Switch-Off Runbook & Decommission Checklist

> **Scope:** Operational preparation only. Do not apply to staging or production without owner sign-off and passing isolated benchmark/privacy gates.

## 1. Env-Only Switch Runbook (Zero Code / Zero Container Removal)

### Pre-flight
1. Confirm migration `20261127120000_pg_search_fts_and_unaccent` is applied and `search_tsv` + GIN/trigram indexes are `VALID` (`CONCURRENTLY` on live tables).
2. Confirm PostgreSQL-only benchmark targets pass on the isolated `100k/1M/10k` dataset (`suggest` p95 < 100 ms, full search p95 < 250 ms, errors < 0.1%, zero privacy leaks).

### Switch-off steps
1. In the environment config for `core` and `async` (worker) containers:
   - Set `OPENSEARCH_URL=` (blank)
   - Set `SEARCH_INDEXER=off`
2. Perform a rolling restart of `core` and `async`.
3. **Verify zero OpenSearch traffic:**
   - Check `core` logs: `OpenSearchClient` logs disabled state; zero `search.fallback` warnings (since PostgreSQL is primary, not fallback).
   - Check Prometheus `/metrics`: `search_fallback_total` stays flat; `http_request_duration_seconds` for `/api/search*` stays within SLA.
   - Check OpenSearch container/cluster HTTP access logs: `0` search/bulk requests after rollout.
   - Smoke-test `/api/search/suggest`, `/api/search?kind=people|posts|orgs`, header typeahead, `/search`, and `@mentions`.

### Rollback (Env-Only)
1. Restore `OPENSEARCH_URL=<previous-url>` and `SEARCH_INDEXER=on` in `core` and `async`.
2. Restart `core` and `async`.
3. Trigger a reconciliation/backfill pass (`SearchReconciliationService` / `SearchBackfillService`) to catch any writes that occurred while `SEARCH_INDEXER=off`.

---

## 2. Later OpenSearch Removal Checklist (Separate Approved Project)

**Do NOT delete shared platform infrastructure:** keep NATS JetStream (`I2HUB_EVENTS` / `i2hub.>`), `event_outbox`, `processed_events`, `audit_log`, `SearchPrivacyService`, Redis search cache, and rate limits.

1. **Application code:**
   - Remove `OpenSearchModule` / `OpenSearchClient` (`backend/libs/search/`) and `SearchIndexModule` (`backend/apps/search-service/indexer/`).
   - Remove OpenSearch query branches from `SearchService` (`suggestOpenSearch`, `peopleOpenSearch`, `orgsOpenSearch`, `postsOpenSearch`).
   - Remove `OpenSearch` fallback counter/branching while keeping `SearchService` metrics.
2. **Database:**
   - Archive/drop `search_index_dlq` table (`20261123130000_search_index_dlq`) only after retention sign-off.
3. **NATS / Messaging:**
   - Delete only the `search-indexer` durable JetStream consumer; **keep** `I2HUB_EVENTS` stream and `event_outbox`.
4. **Containers / Compose / Env / Docs:**
   - Remove the `opensearch` service and `search` profile from `infra/compose/*.yml`, `OPENSEARCH_URL` / `SEARCH_INDEXER` env vars, and update `docs/architecture/` and `infra/README.md`.
5. **Index data:**
   - Snapshot/export `security-auditlog-*` if required by retention policy, then decommission the OpenSearch volume.
