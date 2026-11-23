# I2HUB Search — Read Model

| | |
| --- | --- |
| Status | Release 1 search path active in feature branch: OpenSearch primary, PostgreSQL fallback, async indexer with DLQ, reconciliation, and versioned aliases. |
| Decisions | 22 November 2026: OpenSearch (Apache-2.0), PostgreSQL as the automatic fallback, Redis for cache, REST, indexing through the outbox → NATS JetStream → `async`. |
| Scope | Document shape, strict mappings, event subjects, the indexer skeleton and the staging/local container. No synthetic launch-size data, no baseline database and no load test. |

## 1. What the read model is

PostgreSQL is the system of record and the privacy authority. OpenSearch holds a
searchable **copy** of public data so queries do not have to scan PostgreSQL.
The copy is rebuilt from the row, not patched by an event, so delivery order and
duplicates do not matter.

```
owning service ── outbox (same transaction) ── NATS JetStream ── indexer in async
                                                                     │
                                                          read current row in PostgreSQL
                                                                     │
                                                          bulk write OpenSearch
```

- Search must keep answering when the engine is unavailable: the PostgreSQL
  path is the fallback and uses the same validation, privacy rule and cursor
  contract.
- No indexing happens inside a user's request.
- No query text is stored, in the index, a log or a metric label.

## 2. Indices and aliases

| Kind | Index | Alias | Shards | Replicas |
| --- | --- | --- | --- | --- |
| People | `i2hub-people-v1` | `i2hub-people` | 1 | 1 |
| Posts | `i2hub-posts-v1` | `i2hub-posts` | 2 | 1 |
| Organisations and institutions | `i2hub-organisations-v1` | `i2hub-organisations` | 1 | 1 |

The prefix comes from `OPENSEARCH_INDEX_PREFIX` (default `i2hub`). The version
is bumped when a mapping changes: build the new index, replay events, swap the
alias, drop the old index. `ensureIndex()` only creates a missing index and
never rewrites an existing mapping.

A single-node staging cluster leaves the replica unassigned, so its health is
**yellow**, not green. Yellow is healthy for one node. Production needs three
nodes or a managed cluster; two nodes is not HA.

## 3. Documents

Every document carries `kind`, the entity `id`, `searchVersion` (the source
`updatedAt` in epoch milliseconds) and `updatedAt`. The id is also the document
`_id`, so a write replaces the previous copy.

### Person

| Field | Type | Rule |
| --- | --- | --- |
| `fullName` | keyword + `search_as_you_type` | Searchable for all indexed people |
| `username` | keyword, not indexed | Display handle only |
| `usernameSearch` | keyword + `search_as_you_type` | Searchable handle for non-minors only |
| `avatarUrl` | keyword, not indexed | Display only |
| `headline` | keyword, not indexed | Latest job title · organisation, display only |
| `location` | text + keyword | Public adult profiles only |
| `personas` | keyword | Public adult profiles only |
| `schools`, `employers` | text + keyword arrays | Public adult profiles only |
| `skills` | text + keyword array | Public adult profiles only, up to 30 values |
| `verified` | boolean | Public adult profiles only |
| `private` | boolean | True when profile visibility is not public |
| `minor` | boolean | True when under 18 or date of birth is unknown |

A person is indexed only when not deleted, an `individual`, and
`account_state = active`. Suspended/deleted people are removed. Private
profiles are indexed as card-only fields (name, username, photo, headline)
with `private: true`; headline/photo are stored for display, not searchable.
Location, schools, employers, skills and verification are not indexed for
private profiles. Under-18s (and unknown date of birth) are indexed with
`minor: true`, findable by name only; username/card fields are not searchable.
Query-time PostgreSQL checks are the final authority for visibility, age and
connection access. Email, phone, date of birth, visibility audience, resume
content and contact settings are never stored in a document.

### Post

| Field | Type | Rule |
| --- | --- | --- |
| `postType`, `accountType`, `accountId`, `authorId` | keyword | Filters and the live block check |
| `title` | text + keyword | The main searchable field |
| `body` | text | Capped at 20,000 characters |
| `authorName`, `authorUsername` | text/keyword | Display |
| `authorAvatarUrl` | keyword, not indexed | Display |
| `publishedAt` | date | Recency sort and keyset window |

A post is indexed only when `status = published`, `deleted_at IS NULL` and
`published_at IS NOT NULL` — the feed's rule.

### Organisation / institution

| Field | Type | Rule |
| --- | --- | --- |
| `kind` | keyword | `organization` or `institution` |
| `name` | keyword + `search_as_you_type` | `legal_name` for an organisation, `name` for an institution |
| `slug` | keyword | Required; no page, no result |
| `logoUrl` | keyword, not indexed | Display |
| `city` | text + keyword | Filter |
| `verified` | boolean | Badge |
| `industry` | keyword | Organisation `industry` or institution `type` |

Only `status = approved`, not deleted, with a non-empty slug. Contact email,
contact phone, rejection reason and creator ids are absent.

Mappings use `dynamic: strict`: an unexpected field fails the write instead of
silently growing the index. The privacy test asserts that no field in
`FORBIDDEN_SEARCH_FIELDS` appears in a mapping or a document.

## 4. Events

The subject shape is the shared one:
`i2hub.<service>.<entity>.<verb>.v<N>`. The search indexer accepts **v1** and
ignores the service part, so both of these rebuild a person:

```
i2hub.identity.user.updated.v1
i2hub.profile.profile.updated.v1
```

| Entity token | Index effect |
| --- | --- |
| `user`, `account`, `profile`, `person` | Rebuild or delete the person |
| `post` | Rebuild or delete the post |
| `organization`, `organisation`, `org` | Rebuild or delete the organisation |
| `institution`, `college` | Rebuild or delete the institution |
| `connection`, block, follow, anything else | Acknowledged and ignored; read live |

The id comes from `userId` / `accountId` / `postId` / `organizationId` /
`institutionId`, with `id` as the fallback. A payload with no UUID id is
acknowledged and ignored: rewriting it would not help.

A breaking payload change gets a `v2` subject and a reviewed consumer. The
indexer does not guess at unknown versions.

## 5. Indexing rules

- The consumer is durable and named `search-indexer`, on `I2HUB_EVENTS` with
  filter `i2hub.>`; it starts from the beginning of the 7-day stream on first
  run.
- Up to 100 messages per batch. Duplicate entities in one batch are merged into
  one read and one write.
- One bulk request per batch. Bulk metadata carries `version` and
  `version_type: external_gte`, so a replay or an out-of-order write cannot
  replace a newer document.
- A message is acknowledged only after the bulk write succeeds.
- A failed batch is redelivered after 5 s, up to 5 deliveries. After the last
  delivery the event is stored in `search_index_dlq` for inspect/replay and the
  NATS message is acked (or nak'd if DLQ write fails). DLQ replay uses retry
  backoff.
- A delete of an absent document is success; a 409 conflict is a replay and is
  counted, not failed.

The indexer runs only with `APP_ROLE=worker`, `OPENSEARCH_URL` and `NATS_URL`
set; `SEARCH_INDEXER=off` pauses it. Tests never start it.

## 6. Privacy and failure

| Situation | What happens |
| --- | --- |
| Person becomes private | The next event rebuilds the row as a card-only document (`private: true`); the request-time privacy check returns card+Connect. |
| Person becomes suspended or deleted | The next event rebuilds the row, finds it is not indexable, and deletes the document. The request-time privacy check hides a stale copy in the meantime. |
| Person turns 18 | Query-time PostgreSQL recomputes age as final say. Nightly reconciliation also re-indexes turned-18 people when OS minor/private drift is detected. |
| Block between two people | Not indexed. The live PostgreSQL re-check per page removes the hit. |
| Account deletion | PostgreSQL denies access immediately; the index removal completes in the background and closes the erasure record. |
| OpenSearch down | The client circuit opens; search uses PostgreSQL. A metric records the fallback. |
| Indexer down | Search answers from a slightly older copy; JetStream holds the events. |
| Redis down | No cache; requests go to OpenSearch, then PostgreSQL. |
| PostgreSQL down | Search cannot answer: it is both the privacy check and the fallback. |

The engine is never trusted for visibility. Every page is re-checked in
PostgreSQL before it is returned.

## 7. Metrics

On the internal metrics port (`METRICS_PORT`, never published, no gateway
route):

| Metric | Type | Labels |
| --- | --- | --- |
| `i2hub_search_index_events_total` | counter | `outcome`: `indexed`, `deleted`, `ignored`, `failed` |
| `i2hub_search_index_lag_seconds` | gauge | none; newest event age in the last batch |
| `i2hub_search_dlq_events_total` | counter | `outcome`: `queued`, `replayed`, `failed` |
| `i2hub_search_dlq_pending` | gauge | none; pending DLQ rows, alert above threshold |
| `i2hub_search_reconciliation_total` | counter | `outcome`: `reindexed`, `deleted`, `checked`, `failed` |

No query text, entity id, event payload or document is recorded.

## 8. Running it

Local, off by default:

```bash
docker compose --profile search up -d opensearch
# then in .env:
# OPENSEARCH_URL=https://opensearch:9200
# OPENSEARCH_USERNAME=admin
# OPENSEARCH_PASSWORD=<the value the container starts with>
# OPENSEARCH_TLS_INSECURE=true
```

Staging: `infra/compose/docker-compose.hostinger.yml` runs one node on the
private `search-net`, data at `/srv/i2hub/data/opensearch`. The one-time host
steps (`vm.max_map_count`, folder ownership, `OPENSEARCH_PASSWORD`) are in
`infra/server/README.md` and `infra/compose/README.md`.

## 9. What is not in this phase

- OpenSearch query-path performance/load baseline at 100k+ launch scale (benchmark step).
- DLQ replay automation beyond service method/runbook (manual/ops-triggered replay).
- Dedicated lag alert rules in observability stack (metrics are emitted; alert wiring is ops config).

Phase 2a emitters and the 2b initial backfill service (`SEARCH_BACKFILL=on`, worker role) are now in place; they are validated by CI, not by a live staging deploy yet.

## 10. Tests

| File | What it checks |
| --- | --- |
| `libs/search/opensearch.config.spec.ts` | Off without a URL; URL, credential, number, flag and prefix validation; the password never appears in a description. |
| `libs/search/opensearch.client.spec.ts` | Index creation, NDJSON bulk, version metadata, 404/409 tolerance, circuit breaker, health. |
| `apps/search-service/index/search-documents.spec.ts` | Public-person rule, post rule, organisation rule, list cleaning, private fields absent. |
| `apps/search-service/index/search-indices.spec.ts` | Versioned names, aliases, strict mappings, shard/replica counts, no private fields. |
| `apps/search-service/index/search-events.spec.ts` | Subject parsing, version gate, id extraction. |
| `apps/search-service/indexer/search-index.service.spec.ts` | Index vs delete, deduplication, ignored events, post/institution mapping. |
| `apps/search-service/indexer/search-indexer.worker.spec.ts` | Gating, ack after success, invalid-message terminate, retry and final terminate. |
| `libs/metrics/search-metrics.service.spec.ts` | Indexer counters, lag gauge, no ids in labels. |
