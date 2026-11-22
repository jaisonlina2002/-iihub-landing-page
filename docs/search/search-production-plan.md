# I2HUB Search — Production Plan

| | |
| --- | --- |
| Status | Decisions made; Step 1 (measurement) and the Phase 1 read-model skeleton are in this branch. The OpenSearch query path is not deployed yet. |
| Decisions | 22 November 2026. These replace the engine and cache choices in `search-platform-final-architecture.md` (12 Nov) and in version 1.1 of the Search Module Plan (17 Nov). Version 1.1 still supplies the targets, failure behaviour and release checklist. |
| Scale | 100k+ users, 3k concurrent sessions, 1M posts, 5M engagement rows (`AGENTS.md`). Numbers marked *estimate* are not measured. |

## 1. Decisions

| Area | Decision |
| --- | --- |
| Engine | **OpenSearch** (Apache-2.0), with the existing PostgreSQL search as the automatic fallback. |
| Cache | **Redis stays.** Valkey is not adopted. |
| API | **REST only**, on the existing `/api/search` and `/api/search/suggest` paths. No GraphQL. |
| Indexing | Outbox → NATS JetStream → **indexer running in the `async` container**. Retries, dead-letter queue and nightly reconciliation. |
| Language | **English only** for Release 1. Tamil matching stays possible with Lucene analyzers, but is not a release gate. |
| Query text | **Never stored.** Counts, timings and outcomes only. |
| Source of truth | PostgreSQL always. The engine is a copy and never decides who may be seen. |

Release 1 Step 1 is **not** an engine selection exercise. The engine is chosen; the baseline measures today's PostgreSQL search so later changes have before/after numbers, and so the fallback's capacity is known.

## 2. What search has to do

| Surface | What the person does | Target (p95) | Target (p99) |
| --- | --- | --- | --- |
| Typeahead | Types; sees people, organisations and posts | < 100 ms | < 250 ms |
| Full search | Presses Enter; gets one kind with filters and a cursor | < 250 ms | < 600 ms |
| Freshness | A new post, profile edit or block appears (or disappears) | < 5 s | < 30 s |
| Errors under peak load | Failed requests | < 0.1 % | — |
| Privacy | A private, blocked, suspended or deleted person never appears | Always | Always |

Measured at the API, including the privacy check. A search that cannot reach the engine must still answer from PostgreSQL.

## 3. How large platforms build search

Four public write-ups, each solving a problem I2HUB has.

- **Facebook — Unicorn (VLDB 2013).** An in-memory inverted index over the social graph; typeahead ranks by text match, static rank, social proximity and geography. *I2HUB takes:* text match alone is not enough; mutual connections, shared college or company and city are ranking signals applied after candidate retrieval.
- **Twitter — Earlybird (ICDE 2012).** Lucene split into time slices, a writer plus read-only slices, about 10-second freshness. *I2HUB takes:* posts get relevance and recency sorts; old posts can move to read-only indexes if the index stops rebuilding quickly.
- **Discord.** Elasticsearch fed from a queue; workers batch writes by destination index; many small clusters with a hard index cap instead of a few huge ones. *I2HUB takes:* batched writes from a queue, index caps and alerts, sharding decided by the application.
- **GitHub — Blackbird.** General engines were expensive to host and slow to index for code search, so GitHub built a specialised one. *I2HUB takes:* keep the engine behind one interface so it can be replaced; do not let engine details reach the API or the web app.

Common pattern: the index is a copy, writes arrive through a queue, retrieval is followed by a ranking and permission step, typeahead has a short fast path, and index size has a cap with an alert.

## 4. Architecture

```
  Browser
     │  GET /api/search, /api/search/suggest  (REST)
     ▼
  APISIX ── per-user rate limit (signed in), per-IP (anonymous)
     │
     ▼
  core  (profile-service/people today; search-service owns the engine path later)
     │  1. read the viewer and the query
     │  2. Redis: cached answer for (query, kind, filters, viewer bucket)?
     │  3. OpenSearch: candidate ids (over-fetch ×3)
     │  4. PostgreSQL: one batched privacy check per page
     │  5. re-score with I2HUB signals, keyset page
     ▼
  OpenSearch (3 nodes or managed, one replica per index)
     ▲
     │  bulk writes, versioned
  search indexer in `async`  ◄── NATS JetStream ◄── outbox in each service
```

### 4.1 The parts

| Part | What it is | Why |
| --- | --- | --- |
| `search-service` | The query, ranking and request shape; today served from `profile-service/people` | Stateless; reusable by the engine path and the fallback |
| Indexer | Worker in `async` that consumes events and writes OpenSearch in batches | Indexing never happens inside a user's request (`AGENTS.md` rule 4) |
| OpenSearch | One index per kind, behind an alias | Alias swap gives rebuilds without downtime |
| PostgreSQL | People, posts, organisations, privacy rules, directories | The only authority on visibility |
| Redis | Typeahead and results cache, 30–60 s, keyed by viewer bucket | Repeated prefixes are common; personal signals are not cached |

### 4.2 Request path

**Typeahead**

1. Two-character minimum; the web debounces and cancels the previous request.
2. Redis lookup keyed by normalised query, kinds and viewer bucket (signed in or anonymous). No personal ranking is cached.
3. One OpenSearch multi-search over people, organisations and posts, short fields only.
4. One PostgreSQL query checks every person hit against the same visibility rule the profile page uses.
5. At most 8 rows returned. Results carry a short-lived cache header.

**Full search**

1. Same validation: length cap, filters, cursor.
2. OpenSearch returns up to 3× the page size, leaving room for hits the privacy check removes.
3. One PostgreSQL re-check, then re-score: text score, mutual connections, shared college or company, verified, recent activity.
4. Keyset cursor `(score, id)`; hard page cap; never `OFFSET`.
5. No total count for people — a count would leak private profiles.

### 4.3 Time budget (p95)

| Step | Budget |
| --- | --- |
| Gateway and session | 10 ms |
| Redis | 2 ms |
| OpenSearch | 40 ms |
| PostgreSQL privacy check (one query) | 30 ms |
| Re-score and serialise | 10 ms |
| **Total** | **≤ 100 ms typeahead, ≤ 250 ms full search** |

## 5. Index path

- Each owning service writes an event to its outbox **in the same transaction** as the change (`backend/libs/events`).
- The outbox dispatcher publishes to NATS JetStream (`I2HUB_EVENTS`).
- The indexer in `async` pulls batches (up to 500 events or 1 s), groups by index and sends one bulk request.
- An event is acknowledged only after OpenSearch accepts the write. Failures retry with backoff; after the last try the event goes to the dead-letter stream and raises an alert.
- Every document carries `search_version`. The indexer applies an event only if its version is newer, so replays and out-of-order delivery are harmless.
- A nightly job compares ids and versions between PostgreSQL and the index, one index at a time, and repairs drift. Drift is a metric.

### 5.1 Events

| Event | Index change |
| --- | --- |
| `user.updated`, `profile.updated` | Rebuild the person document |
| `profile.visibility_changed`, `user.suspended` | Rebuild; the request-time check already hides them |
| `account.deleted` | Delete from every index; erasure completes when the index confirms |
| `organization.updated` | Rebuild the organisation |
| `post.published`, `post.updated`, `post.deleted` | Add, rebuild or delete the post |
| `connection.accepted`, `connection.removed`, `user.blocked` | Nothing indexed; connections and blocks are read live |

### 5.2 Rebuild without downtime

1. Build `<index>_new` from PostgreSQL in keyset pages of 1,000.
2. Replay events that arrived during the build.
3. Swap the alias and drop the old index.

## 6. Availability and fallback

| Failure | What happens |
| --- | --- |
| One OpenSearch node down | The replica on another node serves the query; the indexer retries the failed write. |
| OpenSearch cluster unavailable | The client's circuit opens and the PostgreSQL search answers. A metric records the fallback. |
| Indexer down | Search answers from slightly old data. JetStream holds the events; lag alerts at 60 s. |
| Redis down | No cache; every request goes to OpenSearch. |
| PostgreSQL down | Search cannot answer: it is both the privacy check and the fallback. `/health` reports degraded. |

Rule: **search never returns an error because the search engine is down.** The PostgreSQL fallback uses the same validation, privacy rule and cursor contract, so switching does not change what a person may see.

## 7. Privacy and security (DPDP Act 2023, IT Rules 2021)

| Rule | How |
| --- | --- |
| Only what the viewer may see | The engine is never trusted. Every hit is re-checked in PostgreSQL with the rule from `profile-access.ts` / the search SQL. |
| Private profiles | Found by name and username only; education, work and city are not in their document. Today's PostgreSQL search returns public profiles only; the wider rule ships with the engine path. |
| Blocks | Both directions, checked live in the re-check query. |
| Under-18 | No personalised ranking; never in signed-out search. Whether adults may find minors at all is open decision 1. |
| Account deletion | PostgreSQL denies access immediately; index removal runs in the background and closes the deletion record. |
| Query text | Never stored — not in PostgreSQL, logs, metric labels or traces. Metrics carry counts and timings only. |
| Retention | Metrics live in the scrape and Prometheus retention. If daily rollups are added later, they keep counts and timings for 90 days, never query text. |
| Network | OpenSearch has no public port, TLS on, credentials from the environment; only the API and the indexer reach it. |
| Rate limits | Per user when signed in (`RateLimitService.checkSearch`); per IP for anonymous traffic. |
| Scraping | No people counts, a page cap and the rate limits above. |

The privacy notice gets one plain line: "Your name and public profile can be found in I2HUB search. A private profile shows only your name and photo."

## 8. Release 1, Step 1 — measure today's search

Scope is deliberately small: **2–3 days**. It produces before/after numbers and the fallback's capacity, not an engine decision.

### 8.1 Built on this branch

- A metric for every search request: surface, outcome and duration.
- Labels only `kind` (`suggest`, `people`, `posts`, `orgs`) and `outcome` (`ok`, `zero`, `invalid`, `rate_limited`, `error`).
- `GET /metrics` on a **separate internal listener** (`METRICS_PORT`, 9464 on staging). Not on the API port, not published on the host, no APISIX route.
- No query text, user id, cursor or result row in a label. A unit test fails if one appears.
- Unit tests for classification, the scrape output and the two controller routes.

### 8.2 No synthetic baseline

The budget does not include a launch-size synthetic data set. There is no
`iihub_baseline` database, no seeded 100k people / 1M posts and no load test in
this release. Those numbers would have measured a database that does not exist
with traffic that is not real.

Measurement therefore starts when real traffic and real launch data exist. The
same metrics give before/after numbers then, and `EXPLAIN (ANALYZE, BUFFERS)`
on real queries is more useful than on generated rows. The fallback capacity
recommendation waits for that data; it is not guessed here.

When a separate budget exists, the run is: a **separate** database (never
staging data), seeded to launch size with the same indexes, driven during a
CI-idle window, recording p95/p99 per surface, the zero-result rate, the error
rate, PostgreSQL CPU/IO/connections, and plans for people, organisation and
post search. The burst stays short so the shared server is not saturated.

A full soak belongs on the CI-idle window later.

The read-model container and indexer built in Phase 1 are in
`docs/search/search-read-model.md`.

## 9. What we watch

Metrics from the scrape:

| Metric | Type | Labels |
| --- | --- | --- |
| `i2hub_search_requests_total` | counter | `kind`, `outcome` |
| `i2hub_search_duration_seconds` | histogram (seconds) | `kind`, `outcome` |

Useful queries:

```promql
# p95 by surface
histogram_quantile(0.95, sum by (le, kind) (rate(i2hub_search_duration_seconds_bucket[5m])))

# error rate (5xx and unexpected only)
sum(rate(i2hub_search_requests_total{outcome="error"}[5m]))
  / sum(rate(i2hub_search_requests_total[5m]))

# zero-result and rate-limit rate by surface
sum by (kind) (rate(i2hub_search_requests_total{outcome="zero"}[5m]))
sum by (kind) (rate(i2hub_search_requests_total{outcome="rate_limited"}[5m]))
```

Alerts:

| Signal | Alert when |
| --- | --- |
| Typeahead / full-search p95 | Above target for 10 minutes |
| Error rate | Above 1 % for 5 minutes |
| Zero-result rate | Double the 7-day level |
| Indexing lag | Above 60 seconds (when the indexer ships) |
| Dead-letter queue | Any message (when the indexer ships) |
| OpenSearch node health | Any node down for 1 minute |
| PostgreSQL fallback in use | Any use (metric added with the engine client) |
| Hits removed by the privacy check | Above 30 % — stale index or wrong rule |

## 10. Tests and release gates

| Gate | Passes when |
| --- | --- |
| Privacy | Blocked, private, suspended, deleted or under-age people never appear — with a current index, a stale index and an index returning extra hits. Not waivable. |
| Parity | A fixed query set returns the same permitted people through OpenSearch and through the PostgreSQL fallback. |
| Load | Deferred: no synthetic launch-size data and no baseline database in this release. Run on real data when a separate budget exists. |
| Chaos | Stop one node, then the cluster: search keeps answering from the fallback and recovers. |
| Rebuild | A full rebuild completes and its time is recorded. |
| Erasure | `account.deleted` leaves no document within 60 s. |
| Metrics privacy | No query text, user id or cursor appears in the scrape (unit test). |

## 11. Rollout

Each step ships on its own and can be switched off with a flag.

| Step | Ships | Depends on | Size |
| --- | --- | --- | --- |
| 1 | Search metrics and the Step 1 baseline (this branch) | — | S |
| 2 | OpenSearch, indexer in `async`, outbox events, reconciliation; PostgreSQL stays the default | NATS JetStream in place | M |
| 3 | Parity and load on OpenSearch; chaos and erasure tests | 2 | M |
| 4 | Gradual switch: staff, 10 %, 50 %, all users; PostgreSQL fallback stays armed | 3 | M |
| 5 | Typeahead cache, runbooks, release checklist | 4 | S |
| 6 | Locations directory (PostGIS, pincode, LGD) and radius search | 4 | XL |
| 7 | Institutions directory (UDISE+, AISHE after licence check) and the institution picker | 6 | XL |
| 8 | Skills, organisation aliases, consolidated employment | 7 | L |
| 9 | Custom visibility and social ranking on canonical links | 8 | L |
| 10 | "Did you mean", synonym admin, relevance tuning from a judged query set | 9 | M |

Steps 1–5 give fast, typo-tolerant search on data we already have. Steps 6–9 depend on outside datasets and two licence checks.

## 12. Capacity at 100k users (*estimate, not measured*)

| Index | Documents | Raw size | On disk (Lucene ≈ 1.5–2×) |
| --- | --- | --- | --- |
| people | 100k | ~150 MB | ~0.3 GB |
| posts | 1M | ~1.5 GB | ~3 GB |
| organisations | 10k | ~20 MB | < 0.1 GB |
| institutions | ~60k | ~60 MB | ~0.15 GB |
| locations | ~700k | ~200 MB | ~0.4 GB |
| skills | ~10k | < 5 MB | < 0.05 GB |
| **Total** | | | **~4 GB per copy** |

Traffic from 3k concurrent sessions: if 5 % search at once and each search fires 3–4 typeaheads, peak is about **150–300 requests/s**, mostly typeahead.

Starting size, to be checked against Step 1 numbers: three OpenSearch nodes at 4 vCPU / 16 GB RAM / 50 GB SSD, one replica per index (two nodes is not highly available). The API keeps its current size. Caps with alerts: posts index above 5M documents or 30 GB → plan yearly read-only indexes. Heap at about half the RAM, the rest for the filesystem cache; do not size from this table alone.

## 13. Open decisions

| # | Decision | Affects |
| --- | --- | --- |
| 1 | Under-18 search rule (plan 11C) | Privacy check, anonymous search |
| 2 | Owner for the OpenStreetMap and AISHE licence checks | Steps 6 and 7 |
| 3 | OpenSearch node count and size after Step 1 | §12 |
| 4 | Remove the unused Typesense container from `docker-compose.yml` | Cleanup |
| 5 | Release dates for steps 2–5 | Planning |

## Sources

- Facebook — *Unicorn: A System for Searching the Social Graph*, VLDB 2013 ([paper](https://www.cs.uic.edu/~brents/cs494-cdcs/papers/unicorn.pdf)); [Graph Search infrastructure](https://engineering.fb.com/2013/03/06/core-infra/under-the-hood-building-out-the-infrastructure-for-graph-search/)
- Twitter — Busch et al., *Earlybird: Real-Time Search at Twitter*, ICDE 2012 ([paper](https://cs.uwaterloo.ca/~jimmylin/publications/Busch_etal_ICDE2012.pdf))
- Discord — [How Discord indexes trillions of messages](https://discord.com/blog/how-discord-indexes-trillions-of-messages); [How Discord indexes billions of messages](https://discord.com/blog/how-discord-indexes-billions-of-messages)
- GitHub — [The technology behind GitHub's new code search](https://github.blog/engineering/architecture-optimization/the-technology-behind-githubs-new-code-search/)
- OpenSearch — [Documentation](https://docs.opensearch.org/); [Index aliases](https://docs.opensearch.org/latest/im-plugin/index-alias/)
- Metrics — [prom-client](https://github.com/siimon/prom-client)
