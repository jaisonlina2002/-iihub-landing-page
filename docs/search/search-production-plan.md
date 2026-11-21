# I2HUB Search — Production Plan

| | |
| --- | --- |
| Status | Plan. Nothing in this file is built yet. |
| Builds on | `search-platform-final-architecture.md` (engine choice, indexes, directories, phases), `docs/architecture/system-design.md` (search-service, NATS JetStream, Kong), `AGENTS.md` (scale and legal rules) |
| Scale it is built for | 100k+ users, 3k concurrent sessions, 1M posts, 5M engagement rows (AGENTS.md). Numbers marked *estimate* are not measured. |

---

## 1. What search has to do

| Surface | What the person does | Target |
| --- | --- | --- |
| Typeahead (search box) | Types; sees people, organisations, institutions, places as they type | p95 ≤ 100 ms at the API |
| Results page | Presses Enter; sees grouped results, then "See all" per kind | p95 ≤ 300 ms |
| Category pages | People / Posts / Organisations / Institutions with filters | p95 ≤ 300 ms |
| Pickers | College, company, city, skill pickers in forms | p95 ≤ 100 ms |
| Freshness | A new post, profile edit or block shows up (or disappears) in search | p95 ≤ 5 s, worst case ≤ 60 s |
| Privacy | A private, blocked, suspended or deleted person never appears | Always, even when the index is stale |

---

## 2. How large platforms build search

Four public write-ups, picked because each solved one of the problems I2HUB has.

### 2.1 Facebook — Unicorn (social graph search)

- An **in-memory inverted index over the social graph**: people, pages, groups and the edges between them (friend-of, works-at, studied-at). Paper: *Unicorn: A System for Searching the Social Graph*, VLDB 2013.
- Typeahead runs on the same system and ranks by **static rank, text match, social proximity and geographic proximity**.
- Multi-step queries walk edges ("people who work at X and studied at Y") and rank by closeness to the viewer.
- **What I2HUB takes:** text match alone is not enough for people search. Mutual connections, the same college or company, and the same city are ranking signals (§6.3 of the architecture doc). These come from Postgres after the engine returns candidates.

### 2.2 Twitter — Earlybird (real-time search)

- Built on Lucene, changed so a post is searchable **within about 10 seconds**, with about **50 ms** average query time (2012 figures).
- The index is split into **time slices**: one slice is being written, the others are complete and read-only. A front layer ("Blender") sends the query to the slices, merges the results and re-ranks them.
- Recency is the strongest signal for posts; other signals adjust within it.
- **What I2HUB takes:** posts get two sorts (relevance and recent). Older posts can live in separate, read-only indexes later if the posts index grows too large to rebuild quickly.

### 2.3 Discord — trillions of messages (indexing at scale)

- Elasticsearch, fed from a **queue**: workers batch messages **by destination index** and send one bulk request per index, so one bad node only delays its own messages.
- They moved from two large clusters to **many small ones** ("cells"), with a cap of about 200M documents and 50 GB per index. A Lucene index cannot hold more than about 2 billion documents.
- Sharding and routing live in the application, not in the engine.
- **What I2HUB takes:** the indexer is a separate worker that reads events and sends **batched writes**. Index size gets a hard cap with an alert, so a split is planned before it is forced.

### 2.4 GitHub — Blackbird (cost of a general engine)

- GitHub ran Solr, then Elasticsearch, for code search and found them **expensive to host and slow to index**. In 2023 it built its own engine (Blackbird, in Rust) for code.
- **What I2HUB takes:** a general engine is the right start. The engine sits behind one `SearchEngine` interface, so it can be replaced later without changing the API or the web app.

### 2.5 What all four have in common

| Pattern | Facebook | Twitter | Discord | GitHub | I2HUB |
| --- | --- | --- | --- | --- | --- |
| The index is a **copy**, rebuilt from the main database | ✔ | ✔ | ✔ | ✔ | ✔ Postgres is the source of truth |
| Writes reach the index **through a queue**, not inside the user's request | ✔ | ✔ | ✔ | ✔ | ✔ outbox → NATS JetStream → indexer |
| **Retrieve, then rank**: the engine finds candidates, a second step orders them | ✔ | ✔ | — | ✔ | ✔ engine → Postgres re-check → re-score |
| **Social signals** in ranking | ✔ | ✔ | — | — | ✔ connections, shared college/company |
| **Typeahead** uses a small, fast path | ✔ | ✔ | — | — | ✔ suggest endpoint, short fields only |
| Index **split** before it gets too big | ✔ | ✔ time slices | ✔ cells | ✔ | ✔ caps and alerts (§8) |

---

## 3. Architecture

```
  Browser
     │  /api/search, /api/search/suggest
     ▼
  APISIX (gateway) ── per-user rate limit (signed in), per-IP (anonymous)
     │
     ▼
  search-service  (NestJS app, stateless, 2+ replicas)
     │ 1. read the viewer (JWT) and the query
     │ 2. Redis: cached answer for (query, kind, filters, viewer-bucket)? → return
     │ 3. Meilisearch: candidate ids (over-fetch ×3)
     │ 4. Postgres (search schema + read replica): one batched query re-checks
     │    visibility, blocks, account state for every candidate
     │ 5. re-score with I2HUB signals, truncate, respond
     ▼
  Meilisearch A ◄──┐                    ┌──► Meilisearch B
                   │                    │
               search-indexer (worker, 1–2 replicas)
                   ▲
                   │  NATS JetStream, durable consumer "search-indexer"
                   │
  profile · organization · relationship · post · identity services
     each writes its event to its own outbox in the same transaction
```

### 3.1 The parts

| Part | What it is | Why |
| --- | --- | --- |
| `search-service` | API only: suggest, search, category pages | Stateless, scales by adding replicas |
| `search-indexer` | Worker that reads events and writes to Meilisearch | Indexing never slows a user's request (AGENTS.md rule 4) |
| Meilisearch A and B | Two Community Edition (MIT) nodes with the same indexes | CE has no replication (see §6) |
| `search` Postgres schema | Directories (locations, institutions, skills, aliases), `search_index_jobs`, `search_queries_daily` | Owned by search-service only |
| Postgres read replica | The re-check query runs here | Keeps search reads off the primary |
| Redis | Typeahead and results cache, 30–60 s | Repeated prefixes ("ch", "che", "chen") are common |

### 3.2 Events the indexer listens to

From `system-design.md` §8:

| Event | Index change |
| --- | --- |
| `user.updated`, `profile.updated` | Rebuild the person's document |
| `profile.visibility_changed`, `user.suspended` | Rebuild; the API re-check already hides them at once |
| `account.deleted` | Delete from every index, then confirm back (erasure waits for this) |
| `organization.updated` | Rebuild the organisation |
| `post.published`, `post.updated`, `post.deleted` | Add, rebuild, delete the post |
| `connection.accepted`, `connection.removed`, `user.blocked` | Nothing in the index. Connections and blocks are read live from Postgres at query time |

Each document carries `search_version`. The indexer writes only if the event's version is newer than the stored one, so replays and out-of-order events are harmless.

---

## 4. The request path

### 4.1 Typeahead

1. Wait for 2 characters; the web debounces at 150 ms and cancels the previous request.
2. Cache key: normalised query + kinds + viewer bucket (signed in or anonymous). Personal signals are not cached.
3. One Meilisearch multi-search call across `people`, `organizations`, `institutions`, `locations`, with 5 hits each and only short fields (name, username, logo, city).
4. Re-check the people hits in one Postgres query (`WHERE id = ANY($1)`), with the visibility and block rule from `profile-access.ts` — the one place that rule lives.
5. Return at most 8 rows in total.

### 4.2 Full search

1. Same validation (max length, allowed filters).
2. Meilisearch returns up to 3× the page size, to leave room for hits the re-check removes.
3. Postgres re-check, then re-score: text score first, then mutual connections, same institution or organisation, verified, recently active.
4. Keyset cursor (`score, id`) for the next page, never `OFFSET`. A hard cap of 10 pages.
5. No total count for people (the count itself would leak private profiles).

### 4.3 Time budget for one search (p95)

| Step | Budget |
| --- | --- |
| Gateway + auth | 10 ms |
| Redis lookup | 2 ms |
| Meilisearch | 40 ms |
| Postgres re-check (one query, indexed) | 30 ms |
| Re-score and serialise | 10 ms |
| **Total** | **≤ 100 ms typeahead, ≤ 300 ms full search** |

---

## 5. The index path

### 5.1 Steady state

- The outbox dispatcher in each service publishes to NATS JetStream.
- `search-indexer` pulls in batches (up to 500 events or 1 s, whichever comes first), groups them **by index**, and sends one bulk request per index to **both** Meilisearch nodes.
- An event is acked only after both nodes accept the task. Failures retry with backoff; after 5 tries the event goes to a dead-letter stream with an alert.

### 5.2 Rebuild without downtime

1. Build `people_new` from Postgres in pages of 1,000 (keyset).
2. Replay events that arrived during the build.
3. Swap `people` and `people_new` with Meilisearch `swapIndexes`, then drop the old one.

This is used for setting changes (new filterable field, new synonyms) and for recovery.

### 5.3 Nightly reconciliation

A job compares id and `search_version` between Postgres and each node, one index at a time, and fixes any drift. The drift count is a metric. Above 0.1 % it raises an alert.

---

## 6. Availability

Meilisearch Community Edition runs as one node with no replication. Sharding and replication exist only in Enterprise Edition (BUSL licence, v1.37+), and even there writes go through one leader. So:

| Failure | What happens |
| --- | --- |
| One Meilisearch node down | search-service reads from the other (health-checked every 5 s). The indexer keeps writing to the healthy node and queues the rest in JetStream. When the node returns it catches up from the stream or is rebuilt. |
| Both nodes down | search-service switches to the **Postgres path** (today's SQL search, kept on purpose). Slower, no typo tolerance, but correct. A banner is not needed. |
| Indexer down | Search keeps working on slightly old data. JetStream holds the events. Lag alert at 60 s. |
| Postgres replica down | The re-check moves to the primary, with a lower rate limit. |
| Redis down | No cache. Every request goes to the engine. |

Rule: **search never returns an error because the engine is down**. The chaos test in §10 proves it.

---

## 7. Privacy and security (DPDP Act 2023, IT Rules 2021)

| Rule | How |
| --- | --- |
| Only what the viewer may see | The engine is never trusted with permissions. Every hit is re-checked in Postgres with the same rule the profile page uses. |
| Private profiles | A person with a private profile is found by name and username only (the card), never by their education, work or city. Those fields are not in their index document. |
| Blocks | Both directions, checked live in the re-check query. |
| Children (under 18) | No personalised ranking for a viewer under 18 or of unknown age. Under-18 profiles are left out of anonymous search. The open product decision 11C (whether adults can find minors at all) changes only the re-check rule. |
| Account deletion | `account.deleted` removes every document; erasure is complete only after both nodes confirm. Covered by the deletion test. |
| Query logs | Raw query text is not stored. `search_queries` keeps a hash, kind, result count and latency. Daily rollups are kept for 90 days, then deleted. |
| Rate limits | Signed in: per user (60 typeahead / 30 searches a minute). Anonymous: per IP, lower, and limited to organisations, institutions and public posts. |
| Network | Meilisearch has no public port. Master key from the secret store. Only search-service and search-indexer can reach it. |
| Scraping | No total counts for people, a 10-page cap, and the rate limits above. |

Search is a new purpose for profile data, so the privacy notice gets one plain line: "Your name and public profile can be found in I2HUB search. A private profile shows only your name and photo."

---

## 8. Capacity at 100k users (*estimate, not measured*)

| Index | Documents | Raw size | On disk (Meilisearch ≈ 3–4×) |
| --- | --- | --- | --- |
| people | 100k | ~150 MB | ~0.6 GB |
| posts | 1M | ~1.5 GB | ~6 GB |
| organizations | 10k | ~20 MB | < 0.1 GB |
| institutions | ~60k (UDISE+/AISHE subset) | ~60 MB | ~0.2 GB |
| locations | ~700k (pincode, LGD) | ~200 MB | ~0.8 GB |
| skills | ~10k | < 5 MB | < 0.1 GB |
| **Total** | | | **~8 GB per node** |

Traffic, from 3k concurrent sessions: if 5 % are searching at once and a typeahead fires 3–4 requests per search, peak is about **150–300 requests a second**, mostly typeahead.

Sizing per Meilisearch node: 4 vCPU, 16 GB RAM, 50 GB SSD. Two nodes. search-service: 2 replicas of 1 vCPU / 1 GB. Indexer: 1 replica of 1 vCPU / 1 GB.

Caps with alerts: posts index > 5M documents or > 30 GB → plan a split into yearly read-only indexes (the Earlybird pattern). Re-measure with the P0 metrics before buying anything bigger.

---

## 9. What we watch

| Metric | Alert when |
| --- | --- |
| Typeahead p95 / search p95 | > 150 ms / > 400 ms for 10 min |
| Error rate | > 1 % for 5 min |
| Zero-result rate | Doubles from its 7-day level |
| Indexing lag (event time → indexed) | > 60 s |
| Dead-letter count | > 0 |
| Reconciliation drift | > 0.1 % |
| Meilisearch node health | Any node down > 1 min |
| Postgres fallback in use | Any |
| Re-check removal rate (hits dropped by the re-check) | > 30 % — the index is stale or a rule is wrong |

Prometheus, Grafana, Loki, per the architecture doc §7.3.

---

## 10. Tests and release gates

| Gate | Passes when |
| --- | --- |
| Privacy suite | A blocked, private, suspended, deleted or under-age person never appears — with the index current, stale, and returning extra hits. Not waivable. |
| Parity | For a fixed query set, the engine path and the Postgres path return the same permitted people. |
| Tamil | ~200 names in both scripts and ~50 queries with typos: base forms and transliterations match. If not, the engine decision is revisited (OpenSearch). |
| Load | 300 requests a second for 30 min at p95 targets, on a copy seeded to the §8 sizes. |
| Chaos | Stop one node, then both: search keeps answering. |
| Rebuild | A full rebuild of every index completes and the time is recorded. |
| Erasure | `account.deleted` leaves no document on either node within 60 s. |

---

## 11. Rollout

Each step ships on its own and can be turned off with a flag.

| Step | Ships | Depends on | Size |
| --- | --- | --- | --- |
| 1 | Metrics and the search dashboard on today's search | — | M |
| 2 | search-service and search-indexer as their own apps; Meilisearch A and B; outbox events; Postgres path stays the default | NATS JetStream in place | M |
| 3 | Tamil test | 2 | S |
| 4 | People, posts, organisations through Meilisearch behind a flag for staff, then 10 %, 50 %, 100 % | 2, 3, privacy suite | M |
| 5 | Typeahead across people, organisations and posts; Redis cache | 4 | S |
| 6 | Locations directory (PostGIS, pincode, LGD) and radius search | 4 | XL |
| 7 | Institutions directory (UDISE+, AISHE after licence check) and the institution picker | 6 | XL |
| 8 | Skills, organisation aliases, consolidated employment | 7 | L |
| 9 | Custom visibility and social ranking on canonical links | 8 | L |
| 10 | "Did you mean", synonym admin, relevance tuning from a judged query set | 9 | M |

Steps 1–5 give typo-tolerant, fast search on the data we already have. Steps 6–9 are the long data work from the architecture doc (P2–P4) and depend on outside datasets and two licence checks.

---

## 12. Open decisions

| # | Decision | Affects |
| --- | --- | --- |
| 1 | Under-18 search rule (11C) | Re-check rule, anonymous search |
| 2 | ~~Kong or APISIX as the gateway~~ APISIX (decided 19 Nov 2026) | Where rate limits are configured |
| 3 | Meilisearch Enterprise (paid) for replication later, or keep two CE nodes | §6 |
| 4 | Owner for the OSM and AISHE licence checks | Steps 6 and 7 |
| 5 | Remove the unused Typesense container from `docker-compose.yml` | Cleanup |
| 6 | Release date for steps 1–5 | Planning |

---

## Sources

- Facebook — *Unicorn: A System for Searching the Social Graph*, VLDB 2013 ([paper](https://www.cs.uic.edu/~brents/cs494-cdcs/papers/unicorn.pdf)); [Under the hood: building out the infrastructure for Graph Search](https://engineering.fb.com/2013/03/06/core-infra/under-the-hood-building-out-the-infrastructure-for-graph-search/)
- Twitter — Busch et al., *Earlybird: Real-Time Search at Twitter*, ICDE 2012 ([paper](https://cs.uwaterloo.ca/~jimmylin/publications/Busch_etal_ICDE2012.pdf)); [The engineering behind Twitter's new search experience](https://blog.twitter.com/engineering/en_us/a/2011/the-engineering-behind-twitter-s-new-search-experience); [Realtime Search at Twitter, Berlin Buzzwords 2012](https://2012.berlinbuzzwords.de/sites/2012.berlinbuzzwords.de/files/slides/Realtime%20Search%20at%20Twitter-mbusch-bbuzz12.pdf)
- Discord — [How Discord indexes trillions of messages](https://discord.com/blog/how-discord-indexes-trillions-of-messages); [How Discord indexes billions of messages](https://discord.com/blog/how-discord-indexes-billions-of-messages)
- GitHub — [The technology behind GitHub's new code search](https://github.blog/engineering/architecture-optimization/the-technology-behind-githubs-new-code-search/)
- Meilisearch — [Sharding and replication](https://www.meilisearch.com/docs/capabilities/platform/infrastructure/sharding_and_replication); [Configure replication](https://www.meilisearch.com/docs/resources/self_hosting/sharding/configure_replication)
