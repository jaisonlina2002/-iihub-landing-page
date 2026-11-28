# PostgreSQL Search Behaviour

| | |
| --- | --- |
| Status | Living reference for the current search behaviour on `development`. |
| Scope | Dashboard/site search, people/org/post search, GraphQL search, and the PostgreSQL fallback/primary behaviour implemented in `backend/apps/search-service/search/search.service.ts`. |
| Source of truth | PostgreSQL owns visibility and content. OpenSearch is the query accelerator when configured; PostgreSQL is the fallback and remains the authoritative recheck path. |

## 1. Capture Baseline / Counts

Capture these before and after a search rollout or removal. Record the command, timestamp, environment, and output in the deploy/smoke report.

### Runtime counts (PostgreSQL)

```sql
SELECT count(*) AS people FROM users
WHERE deleted_at IS NULL AND account_type = 'individual' AND account_state = 'active';

SELECT count(*) AS public_people FROM users
WHERE deleted_at IS NULL AND account_type = 'individual' AND account_state = 'active'
  AND visibility = 'public' AND allow_alert_matching = true;

SELECT count(*) AS posts FROM posts
WHERE status = 'published' AND deleted_at IS NULL AND published_at IS NOT NULL;

SELECT count(*) AS organizations FROM organizations
WHERE deleted_at IS NULL AND status = 'approved' AND slug IS NOT NULL;

SELECT count(*) AS institutions FROM institutions
WHERE deleted_at IS NULL AND status = 'approved' AND slug IS NOT NULL;

SELECT count(*) AS search_index_dlq_pending
FROM search_index_dlq
WHERE replayed_at IS NULL;
```

### Search metrics

From the internal metrics endpoint (`METRICS_PORT`, not public):

```promql
sum(rate(i2hub_search_requests_total[5m])) by (kind, outcome)
histogram_quantile(0.95, sum by (le, kind) (rate(i2hub_search_duration_seconds_bucket[5m])))
sum(rate(i2hub_search_fallback_total[5m])) by (kind)
```

### Historical baseline

The Release 1 synthetic baseline is recorded in [`release1-baseline.md`](./release1-baseline.md). It measured 100k people / 10k orgs / 1M posts on a local single-node harness; it is not a production forecast. The 1M synthetic benchmark scripts were removed; production/staging behaviour is watched through request metrics, smoke tests, and real-data checks.

## 2. PostgreSQL Query Path

The search API is served by `SearchService` (`backend/apps/search-service/search/search.service.ts`) and exposed through:

- REST: `GET /api/search/suggest?q=...`
- REST: `GET /api/search?q=...&kind=people|posts|orgs&cursor=&limit=&school=&org=&city=`
- GraphQL: `suggest(q: String!)` and `search(q: String!, kind: String!, ...)`

### Request flow

1. Validate and normalize query text (`likePattern`): trim, collapse whitespace, lowercase, min 2 chars, max 80 chars.
2. Resolve viewer bucket (`signed-out`, `adult`, `minor-safe`) for cache partitioning.
3. Read Redis cache key `search:cache:v1:<sha256(parts)>` (45s TTL). Cache is best-effort.
4. If OpenSearch is enabled, try OpenSearch first. On `OpenSearchUnavailableError`, record `search.fallback` metric/log and run PostgreSQL fallback. Other errors are not silently converted to fallback.
5. Recheck every returned hit in PostgreSQL through `SearchPrivacyService` before responding. OpenSearch is never trusted for visibility.

### Suggest

- People: 3 hits, OpenSearch or PostgreSQL.
- Orgs: 3 hits, OpenSearch or PostgreSQL.
- Posts: 2 hits only when query length >= 3; otherwise empty.
- Total capped to 8 after privacy recheck.

### People (PostgreSQL fallback)

- Query: `pg_trgm`/`ILIKE` over `users.full_name` and `username`, with fuzzy username match for handles >= 4 chars (`%` operator).
- Visibility gates: not deleted, `account_type='individual'`, `account_state='active'`, `visibility='public'`, `allow_alert_matching`, not self, not blocked either direction.
- Minor rule: signed-out search excludes minors/unknown DOB. Signed-in minor-safe viewers do not receive personalized proximity boosts for minors; username matching is restricted to adult profiles where applicable by the query rules in code.
- Filters: `school`, `org`, `city` are optional contains filters applied through education/employment/location predicates.
- Ranking: exact/prefix/contains rank bucket, network proximity (friends, mutuals, shared school/org, city) for adult viewers, trigram similarity bucket, then name/id.
- Cursor: keyset `(rank, -proximity, -sim_bucket, lname, user_id)`.
- Shape: id, fullName, username, avatarUrl, location, personas, verified.

### Organisations / Institutions (PostgreSQL fallback)

- Union of `organizations` and `institutions`.
- Eligibility: not deleted, `status='approved'`, slug present.
- Match: `legal_name`/`name` contains query via unaccented lower LIKE.
- Ranking: prefix bucket, lower name, id.
- Cursor: keyset `(rank, lname, id)`.
- Shape: id, kind (`organization`/`institution`), name, slug, logoUrl, city, verified.

### Posts (PostgreSQL fallback)

- Minimum 3 chars; shorter post queries return empty.
- Candidates: union of FTS match on `posts.search_tsv`, title ILIKE/trigram window, and author-name FTS; bounded by recent candidate limits.
- Eligibility: published, not deleted, author active/not deleted, visible by post visibility SQL, not blocked.
- Ranking: `ts_rank_cd` with weighted title/body/author text + trigram similarity + recency decay + small verified-author boost.
- Cursor: keyset `(rank_bucket, published_at, id, snap)`.
- Shape: id, postType, title, excerpt (left 240), publishedAt, author displayName/avatarUrl/username.

## 3. Relevance Caveats

- **Short queries**: people/org minimum is 2 chars; posts minimum is 3 chars. Very short post queries intentionally return no post hits.
- **Prefix/contains bias**: PostgreSQL fallback favours prefix and trigram contains matches; it is not semantic search.
- **People filters are coarse contains filters**: `school`, `org`, and `city` are text contains matches, not canonical entity IDs.
- **Minor/privacy rules reduce recall**: minors/unknown-age profiles are name-only and excluded from signed-out search; private profiles are card-only and never expose sensitive fields.
- **Posts depend on FTS configuration and indexes**: `search_tsv`, trigram indexes, and post visibility rules affect recall/latency.
- **OpenSearch/Postgres parity is behavioural, not byte-identical**: both paths return the same contract and pass privacy recheck, but ranking and candidate selection can differ slightly.
- **No query-text logging**: metrics record kind/outcome/duration/fallback only; do not add query text to logs, metrics, or traces.

## 4. Rollout Recommendation

- Keep PostgreSQL as the correctness and privacy authority. Any engine path must preserve the same API contract, cursor semantics, and `SearchPrivacyService` recheck.
- Treat OpenSearch as optional acceleration, not the source of truth. Fallback to PostgreSQL must remain available until PostgreSQL-only performance is proven at target load.
- Before removing OpenSearch: capture DLQ count, take/verify OpenSearch data backup, deploy, smoke test dashboard search, people/posts/orgs search, and GraphQL search (approved hash 200, unknown hash 400).
- After removal: watch `i2hub_search_requests_total`, `i2hub_search_duration_seconds`, error/zero-result rates, and PostgreSQL CPU/IO. Keep backup until the rollback window closes.

## 5. Final Decision

The authoritative decision remains [`../../../reports/Search architecture final decision.md`](../../../reports/Search%20architecture%20final%20decision.md) and [`search-production-plan.md`](./search-production-plan.md):

- **Long-term target**: PostgreSQL-only.
- **Immediate production cutover**: NO-GO until real-data/staging evidence is sufficient.
- **Temporary hybrid (PostgreSQL + OpenSearch)**: KEEP as rollback path while cutover evidence is incomplete.
- **Staging validation**: GO.
- **PostgreSQL-only implementation / production rollout**: CONDITIONAL GO.
- **OpenSearch decommissioning**: CONDITIONAL GO after acceptance criteria pass and rollback window is respected.

This document describes current behaviour; it does not override the final decision report.
