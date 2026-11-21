# I2HUB Search Engine — Existing System Architecture Discovery

**Status:** Discovery only. Nothing was implemented. No application code, schema, dependency, container, workflow or infrastructure was changed to produce this document.
**Date:** 12 November 2026
**Scope:** §1–§11 of the brief, plus an executive summary and a source-of-truth matrix.
**Method:** read from the working tree, cross-checked against `origin/development` (`1825324d`) for files another session has uncommitted changes to; inspected live PostgreSQL (`iihub_local`, `iihub_scale`) and MongoDB (`iihub`, `iihub_scale`); read `docs/engineering-baseline.md`, `docs/adr/0001-notification-store.md` and `docs/runbooks/deployment-rollback.md`; verified every third-party licence and version against the vendor's own pages on 12 Nov 2026.

**Companion document:** `docs/search/search-platform-discovery.md` (the earlier, broader assessment — engine comparison, external datasets, a 10-phase roadmap). This document goes deeper on **data ownership**, **MongoDB feasibility** and **the questions that need your decision**, and supersedes that report where they disagree.

## How to read this document

| Tag | Meaning |
| --- | --- |
| **[V]** | **Verified.** Read from the repository, the Prisma schema, a live database, a running container, or a checked-in engineering document. |
| **[A]** | **Assumption.** A reasoned inference from verified facts. Stated as an inference, not a fact. |
| **[R]** | **Recommendation.** A proposal. Not decided, not built. |
| **[U]** | **Unknown.** The data does not exist in the repository or the databases. Deliberately not invented. |

No traffic figure, latency or user number in this document is estimated. Where a measurement does not exist, it is marked **[U]**.

---

# 0. Executive summary

## 0.1 The eight findings that decide the design

**1. Search is PostgreSQL-only, and it is a trigram `LIKE` — not a search engine.** **[V]**
Every search path is `lower(column) LIKE '%term%'` served by five `pg_trgm` GIN indexes. There is no `tsvector` column, no FTS GIN index, no `PostGIS`, no dedicated engine. A Typesense 28.0 container is declared in `docker-compose.yml` but **no code touches it** — the only mention in the entire codebase is one comment in `search.service.ts` saying "Typesense is the later option". It is absent from the staging compose and was never deployed.

**2. MongoDB holds notifications and nothing else.** **[V]**
One collection, `notifications`, in one database. No posts, no profiles, no comments, no search documents. Everything else — 34 tables — is PostgreSQL. **Any question about "MongoDB as the search store" is currently moot: MongoDB has no search-relevant data.**

**3. The data model, not the engine, is the bottleneck.** **[V]**
`recognised_institutions` exists with a `normalised_name` unique key and a claim flow — and holds **0 rows**. `institutions` holds 3 locally and **0 in the 1M-row scale database**. `user_education.institution_name` is free text with **0 of 4** rows linked to an institution. `users.location` is free text. `users.skills` is a `varchar[]`. `organizations` has **no `state` column**. Locations exist only as a **TypeScript literal** (`src/alerts/places.ts`: 36 states, 262 city names + aliases, 63 coordinates) that the search path never consults. **No engine can rank "Bishop Heber College" above "Greenfield College of Engineering" without canonical records that do not yet exist.**

**4. There is no observability of any kind.** **[V]**
No Prometheus, Grafana, OpenTelemetry, Loki, Sentry, APM or log aggregation. NestJS Observe is **wired in but disabled** — it is gated on `OBSERVE_APP_KEY`/`OBSERVE_APP_SECRET`, and neither is set in any environment file. There is no request logging, no search metrics, and **no backup script of any kind** in the repo (no `pg_dump`, no `mongodump`, no scheduled job). **Every search metric in §10 is currently [U].**

**5. MongoDB Community Edition search is now real, and it is not available to you today.** **[V]**
MongoDB Search (`$search`, `$searchMeta`, `$vectorSearch`, `$rankFusion`, `$scoreFusion`) reached **general availability on 30 June 2026** for Community Edition, free under SSPL. It is built on Apache Lucene and supports autocomplete, fuzzy matching, faceting and hybrid search. **It requires MongoDB 8.2+ and runs as a separate `mongot` binary alongside `mongod`.** You run **MongoDB 7.0.43**. So this is not "MongoDB has no search" — it is "MongoDB's search arrived this year, behind a major version upgrade and a second process". See §6.

**6. The queues are database tables, and there is no broker.** **[V]**
`email_outbox`, `alert_match_jobs` and `org_fanout_jobs` are durable queue tables polled by `setInterval` workers **inside the API process**, claimed with `SKIP LOCKED`. The fan-out path already proves the pattern at **646 rows/s** with replay safety via a unique `event_id`. **This is the pattern a search indexer should follow** — no new infrastructure, no new dependency.

**7. There is already a facet-index to learn from.** **[V]**
`notification_rules` + `notification_rule_anchors (facet, value, rule_id)` is an inverted index over alert keywords, maintained by the alert worker, with a `(rule_id, post_id)` unique key for replay safety. It is the closest thing to a search index I2HUB already has.

**8. Deployment of a new service is a compose edit — and the deploy pipeline is gated.** **[V]**
`infra/server/old-gcp-vm/docker-compose.staging.yml` defines one user-defined network (`i2hub-net`) and named volumes; a new service joins by adding a block. But `docs/runbooks/deployment-rollback.md` is still marked **DRAFT**, the staging SSH secrets are with the Infra team, and the workflow is `workflow_dispatch` only, gated on the literal phrase `deploy`. **There is no production environment at all.**

## 0.2 What the measured numbers say

From `docs/engineering-baseline.md` §8 and §8.6 — `EXPLAIN (ANALYZE, BUFFERS)` against the 1M-row `iihub_scale`, warm: **[V]**

| Path | Time | Notes |
| --- | --- | --- |
| People suggestions | **2.4 ms** | trigram GIN |
| People search | **15 ms** | trigram GIN |
| People search + block exclusion | **33.5 ms** | 1,111 candidates examined |
| Post title search (current two-step) | **2.5 – 31.7 ms** | step 1 always; step 2 fallback 4.5–513 ms |
| Post title search (before the fix) | **1.2 ms – 61 s** | the problem the windowed index solved |
| Post title search, 2-char term | was **26,507 ms** | now rejected before running |

**Reading these correctly:** the trigram index narrows 289,140 users to ~1,111 candidates and the API then re-checks blocks against Postgres. That shape — *engine narrows, database decides* — is the pattern any replacement must preserve.

## 0.3 The recommendation, in one line

**Keep PostgreSQL as the source of truth and the authorisation layer; add Meilisearch as a rebuildable derived index; add PostGIS for locations; build the institution and location master directories first.** **[R]**

Full reasoning in §6.6. The short version: Meilisearch is MIT (permissive), memory-mapped disk (not RAM-capped), has Charabia tokenisation with Indic support, and is one binary with no JVM. MongoDB Community search is a genuine option but needs MongoDB 8.2+ plus a `mongot` sidecar **and** puts Lucene inside a database that currently holds only notifications. Typesense is GPL-3 and RAM-only. OpenSearch is Apache-2.0 but JVM-heavy. Elasticsearch is AGPLv3/SSPL/ELv2.

**But the ordering matters more than the engine.** Phases 1–2 of any plan (audit + engine deployment) can start immediately. **Phases 3–4 (institution and location master directories) are the long poles and must precede any meaningful relevance work**, because they need external dataset ingestion and data-quality decisions that no amount of engineering shortcuts.

## 0.4 §11 in one line

**There are 34 questions in §11 that need your decision. The five that block the most: anonymous search, the relevance-vs-recency default for posts, whether Tamil is a launch requirement, whether the institution directory is a launch requirement at all, and whether I2HUB stays non-commercial (which decides the Meilisearch EE question at 10M users).**

---

# 1. Existing application architecture

## 1.1 Frontend architecture and search-related components

| Aspect | Finding | Tag |
| --- | --- | --- |
| Framework | Next.js **15.5.29**, App Router (`src/app/`), React **19.3.1** | [V] |
| Language / styling | TypeScript 5, Tailwind CSS **3.4.1** | [V] |
| Data | axios for HTTP; **socket.io-client 4.8.4** for realtime | [V] |
| Media | jspdf, mammoth (docx→html), pdfjs-dist, tesseract.js (OCR), lottie-react | [V] |
| Tests | Jest + React Testing Library; ESLint via `next lint` | [V] |
| Location | `frontend` | [V] |

**Search-related frontend components** (all four are the entire search UI): **[V]**

| File | Role |
| --- | --- |
| `frontend/src/components/app/SiteSearch.tsx` | The header bar. A **form**, not a live filter — submit goes to `/search?q=`. Collapses to an icon below the `sm` breakpoint. |
| `frontend/src/components/app/SearchSuggestions.tsx` | The typeahead. 250 ms debounce. `flattenSuggestions` merges the three kinds into one flat, arrow-key-navigable list. |
| `frontend/src/app/search/page.tsx` | The results page. Three tabs (`People`, `Posts`, `Organisations`), one cursor per tab with "Show more", and `school`/`org`/`city` filters **on the People tab only**. |
| `frontend/src/lib/api/people.ts` | The client. `PersonHit`, `OrgHit`, `PostHit`, `SearchSuggestions`, `PeopleFilters`. |

**Everything else that shows a name** — the network page, the org people tab, connection cards, the public profile — reads its own API, not the search module. **[V]**

## 1.2 Backend architecture, modules, services and API structure

| Aspect | Finding | Tag |
| --- | --- | --- |
| Framework | NestJS **12** (`@nestjs/common` ^12.0.1, platform-express) | [V] |
| ORM | Prisma **7.10** (`@prisma/client` ^7.10.0, `@prisma/adapter-pg`) | [V] |
| Validation | class-validator + class-transformer, global `ValidationPipe` with `whitelist` + `forbidNonWhitelisted` + `transform` | [V] |
| Scheduling | `@nestjs/schedule` 12 | [V] |
| Realtime | `@nestjs/websockets` / `platform-socket.io` 12.4, `@socket.io/redis-adapter` 8.3 | [V] |
| Auth | `@nestjs/jwt` 12, bcryptjs 3 | [V] |
| Runtime | Node **24** | [V] |
| Location | `backend` — **one** deployable backend | [V] |

**It is a modular monolith, not microservices.** Feature modules: `auth` (session, google, rbac, registration, dto), `people`, `alerts`, `affiliations`, `notifications`, `account`, `audit`, `rate-limit`, `redis`, `prisma`, `health`, `profile`, `org-*`. Modules communicate by direct in-process injection. There is **no service-to-service HTTP, no message bus and no service registry**. **[V]**

**API structure:** controllers are thin; services hold the logic; **there is no repository layer** (no `repository/` directory, no `*Repository` class anywhere). Data access is Prisma inside the service, or raw `$queryRaw` where a query must be hand-shaped. **[V]**

## 1.3 Current database architecture

| Store | Version deployed | Role | Tag |
| --- | --- | --- | --- |
| **PostgreSQL** | **16.15** (16-alpine) | System of record. **34 tables.** Prisma-managed. | [V] |
| **MongoDB** | **7.0.43** (mongo:7) | **Notifications only.** | [V] |
| **Redis** | 7-alpine | Sessions, rate limits, socket adapter, notification counters. | [V] |

**PostgreSQL extensions installed:** `pg_trgm` 1.6, `pgcrypto` 1.3, `plpgsql` 1.0. **[V]**
**Not installed:** `postgis`, `pgmq`, `vector`. No `tsvector` column exists in any table. No FTS GIN index exists. **[V]**

**Migrations:** 52 applied in `iihub_local`; **71 migration directories** on `origin/development` (latest `20261112100000_connection_withdrawn`). **[V]**

## 1.4 How PostgreSQL and MongoDB are currently used

**PostgreSQL** holds everything except notifications: users, institutions, organisations, posts, comments, likes, connections, follows, education, employment, affiliations, alert rules, alert matches, audit log, credit ledger, sessions' durable state, platform admins, device records, resumes, and the three job-queue tables. **[V]**

**MongoDB** holds exactly one collection:

| Collection | Documents (local / scale) | Purpose |
| --- | --- | --- |
| `notifications` | 55 / **1,000,000** | The notification feed. |
| `migrations` | 1 | A migration marker. |
| `meta` (scale only) | 1 | Seed metadata. |

**Document shape** (`notifications`): **[V]**

```json
{
  "_id": "uuid",
  "user_id": "uuid",
  "type": "comment" | "connection_request" | "...",
  "payload": { "title": "...", "body": "...", "data": null },
  "read_status": true,
  "created_at": "ISODate",
  "event_id": "uuid",
  "actor_id": "uuid",
  "entity_type": "post",
  "entity_id": "uuid",
  "deleted_at": null
}
```

**Indexes on `notifications`:** **[V]**

| Index | Keys | Purpose |
| --- | --- | --- |
| `user_event_unique` | `{user_id: 1, event_id: 1}` UNIQUE | **Duplicate-event prevention** — the same pattern a search indexer needs. |
| `user_list` | `{user_id: 1, deleted_at: 1, created_at: -1, _id: -1}` | Keyset paging. |
| `user_unread` | `{user_id: 1, read_status: 1, deleted_at: 1}` | Unread counts, mark-all-read. |
| `actor` | `{actor_id: 1}` | Account erasure. |
| `retention_ttl` | `{created_at: 1}` **TTL 5,184,000 s = 60 days** | Retention. |

**MongoDB is queried with plain `find().sort().limit()` — there is not one aggregation pipeline in the codebase.** No `$match`, no `$facet`, no `$search`. **[V]**

**Why MongoDB holds notifications** — `docs/adr/0001-notification-store.md` (marked *proposed, needs sign-off*) argues from a 10M-user target: **"Assume 2M daily active users and ~10 notifications each: ~20M new rows/day, ~1.2B rows at the 60-day retention."** PostgreSQL would bloat on retention; MongoDB's TTL index expires rows with no job. That ADR's assumptions are **planning assumptions, explicitly "not measured"**. **[V]** for the text, **[A]** for the numbers being real.

**That 2M DAU figure is the only user-activity number in the repository.** It is an assumption in a proposed ADR, not a measurement — see §7.2.

## 1.5 Redis usage and caching strategy

Redis does four jobs. **None of them is a general-purpose cache.** **[V]**

| Job | Mechanism | Notes |
| --- | --- | --- |
| **Sessions (authoritative)** | Hash `session:<userId>`; each field is a session id whose JSON is `{refreshHash, createdAt, lastSeenAt, lastActiveAt, expiresAt}`. All transitions are **Lua scripts** (`session.scripts.ts`) so "single-use refresh token" and "max 3 sessions" hold under concurrency. | Idle window measured against `lastActiveAt` (last *real* user action), not `lastSeenAt`. Absolute cap 30 days. |
| **Rate limiting** | `INCR` + `EXPIRE`, fixed window, per person. | `RATE_LIMITS.SEARCH` = **120/60 s**, shared by the typeahead and the results endpoint. |
| **Socket.io adapter** | `@socket.io/redis-adapter`. | Lets multiple API instances share one namespace. The gateway joins `notif:{userId}`. |
| **Notification counters** | `notif:{userId}:count`, `notif:{userId}:latest`, `pendingKey(userId, channel)`. | `account-deletion.service.ts` `del`s the first two on erasure. The ADR states the unread count "lives in Redis and is moved atomically; never `count(*)`". |

**There is no cache in front of any search endpoint.** **[V]**

## 1.6 Background workers, queues, scheduled jobs and event processing

**There is no message broker.** No BullMQ, no RabbitMQ, no Kafka, no `pgmq` — verified by dependency inspection and by the absence of any broker in either compose file. **[V]**

**The queue is the database.** Three tables, each polled by a `setInterval` worker **running inside the API process**: **[V]**

| Queue table | Worker | Job | Claim |
| --- | --- | --- | --- |
| `email_outbox` | `mail-worker.service.ts` | Outbound email. | `SKIP LOCKED`, measured **16.8 ms**. Unique `dedupe_key`. |
| `alert_match_jobs` | `alert-worker.service.ts` | Match new posts against alert rules. | `SKIP LOCKED`, measured **5.2 ms**. |
| `org_fanout_jobs` | `org-fanout-worker.service.ts` | Fan a post out to organisation followers. | **646 rows/s** measured (5,000 in 7.7 s), capped by `ORG_FANOUT_MAX_PER_POST`. |

Plus three retention sweepers on `setInterval`: `device-retention`, `notification-retention`, attachment-cleanup. **[V]**

**Replay safety is already solved and proven.** The fan-out load test re-ran the fan-out and wrote **no** duplicate rows — a unique `event_id` makes a replay a no-op. The alert path has a unique `(rule_id, post_id)`. **[V]**

**The event-processing model that exists today:** write → commit → a queue row → a poller picks it up → idempotent work → a status update. **A search indexer is a fourth instance of this exact pattern.** **[R]**

## 1.7 Authentication, authorization and permission validation

| Aspect | Finding | Tag |
| --- | --- | --- |
| Tokens | JWT access + opaque refresh (hashed in the Redis session hash) | [V] |
| Session model | Redis hash, Lua-script transitions, max 3 live sessions, same-device replacement, 1-hour idle, 30-day absolute cap | [V] |
| Guards | `SessionGuard`, `RbacGuard`, `RateLimitGuard` — all registered as global `APP_GUARD`s in `auth.module.ts` | [V] |
| Identity sources | Email OTP, Google OAuth, org registration, platform-admin auth | [V] |
| Authorisation data | `platform_admins`; `org_members` (role, status); `institution_members` (role, status, designation); `user_connections` (status incl. `blocked`) | [V] |
| Profile visibility | `users.visibility` ∈ {`public`, `private`, `custom`} (CHECK-constrained) + `visibility_audience` (`college`\|`work`\|`school`) + `visibility_people` (usernames, ≤25) | [V] |
| Permission model | **The permission model is *visibility*, not RBAC.** RBAC (`RbacGuard`) governs platform-admin surfaces; what a person may see is governed by `visibility` + `allow_alert_matching` + block state. | [R] |

**The SQL-injection posture is strong and test-enforced.** `sql-injection-audit.spec.ts` scans the whole service and **bans** `$queryRawUnsafe`, `$executeRawUnsafe` and string-concatenated SQL fragments. All search SQL uses Prisma tagged templates. `LIKE` metacharacters are escaped by `escapeLike` before being passed as a value. **[V]**

## 1.8 Deployment architecture and internal service communication

**`infra/server/old-gcp-vm/docker-compose.staging.yml` — six services on one network:** **[V]**

| Service | Image | Notes |
| --- | --- | --- |
| `caddy` | `caddy:2-alpine` | Publishes 80/443. `reverse_proxy web:3000` / `identity-access:4000`. `protocols h1 h2` (HTTP/3 deliberately off, with a documented reason). `X-Robots-Tag: noindex, nofollow`. |
| `postgres` | `postgres:16-alpine` | `postgres_data` volume. |
| `redis` | `redis:7-alpine` | `redis_data` volume. |
| `mongo` | `mongo:7` | `mongo_data` volume. **Cache capped**: `--wiredTigerCacheSizeGB 0.25`. |
| `identity-access` | `${API_IMAGE}` from GHCR | `depends_on` postgres/redis/mongo `condition: service_healthy`. Binds `/srv/media:/app/media` (the dedicated media disk, mounted via `fstab` on the VM). Health: `wget --spider http://localhost:4000/health`. |
| `web` | `${WEB_IMAGE}` from GHCR | `API_URL: http://identity-access:4000`. |

**Network:** one user-defined bridge, `i2hub-net`. **Volumes:** `postgres_data`, `redis_data`, `mongo_data`, `caddy_data`, `caddy_config`, plus the `/srv/media` bind mount. **[V]**

**No resource limits** (`mem_limit` / `deploy.resources`) are set on any service except Mongo's cache flag. **[V]**

**Internal service communication:** the browser calls the API directly through Caddy on a separate hostname — **there is no API gateway process**. Caddy is a dumb reverse proxy; rate limiting, authentication and authorisation all live in NestJS. Service-to-service calls use the Compose service name (`http://identity-access:4000`). The API talks to Postgres, Mongo and Redis over the compose network using credentials from the VM's `.env`. **[V]**

**The deploy pipeline** (`.github/workflows/deploy.yml`): **[V]**

| Stage | Behaviour |
| --- | --- |
| Trigger | `workflow_dispatch` **only**, gated on the input `confirm` being exactly `deploy`. |
| Concurrency | Group `deploy-staging`, `cancel-in-progress: false` — "killing a deploy halfway leaves the box running a mix of old and new images". |
| Environment | GitHub Environment `staging` — Infra can attach approval rules. |
| Preflight | Checks the phrase, checks SSH secrets, validates the key is a usable private key (catches CRLF damage), normalises the GHCR image name. |
| Build | Buildx builds the API and web images, pushes to GHCR tagged with the **commit SHA** (not `latest` — "a SHA never moves"). |
| Deploy | SSH in → `docker compose pull` → **`prisma migrate deploy` as an explicit one-off** → `docker compose up -d` → poll both health endpoints. |
| Rollback | `docs/runbooks/deployment-rollback.md` — a deploy of an older commit. |

**Two caveats about the pipeline, both verified:** **[V]**

- `docs/runbooks/deployment-rollback.md` is headed **"Status: DRAFT. The pipeline is written but cannot run yet. `STAGING_SSH_HOST`, `STAGING_SSH_USER` and `STAGING_SSH_KEY` are still with the Infra/PM team."**
- The workflow file itself carries the same note. **There is no production environment, no production compose file and no production workflow.**

**How a new service (a search engine) would be deployed independently:** add a block to `infra/server/old-gcp-vm/docker-compose.staging.yml` with its own named volume, join `i2hub-net`, publish **no** host port, and set `depends_on` health conditions. The API reaches it by service name. The image is built in the same GHCR workflow (a third build step) and pulled by the same deploy job. **[R]**

## 1.9 Source of truth per major entity

| Entity | Source of truth | Why | Tag |
| --- | --- | --- | --- |
| Users & profiles | **PostgreSQL** `users` | The only copy. Mongo holds nothing about people. | [V] |
| Institutions | **PostgreSQL** `institutions` + `recognised_institutions` | The canonical master is empty; `institutions` holds the real (3-row) data. | [V] |
| Organisations | **PostgreSQL** `organizations` | Sole copy. | [V] |
| Employment / education | **PostgreSQL** `user_employment`, `user_education` | Free-text names plus nullable FKs. | [V] |
| Locations | **Nowhere.** | Free text in `users.location` / `organizations.city`; a TypeScript literal in `src/alerts/places.ts`. | [V] |
| Skills | **Nowhere.** | `users.skills` is a `varchar[]`; suggestions come from a hard-coded TS catalogue. | [V] |
| Posts & content | **PostgreSQL** `posts` (+ comments, likes, reshares, stats, attachments) | `posts.details` is a JSON blob for type-specific fields. | [V] |
| Notifications | **MongoDB** `notifications` | Deliberate, per the ADR. `notification_preferences` stays in PostgreSQL. | [V] |
| Sessions | **Redis** | Authoritative for liveness; PostgreSQL has no session table. | [V] |
| Alert rules | **PostgreSQL** `notification_rules` + `notification_rule_anchors` | The facet inverted index. | [V] |
| Audit | **PostgreSQL** `audit_log` | 2,050,000 rows at scale. | [V] |

## 1.10 Architecture diagram (as-is)

```
                            ┌───────────────────────────────────────────────┐
                            │            Caddy 2 (staging)                │
                            │  protocols h1 h2 · Let's Encrypt           │
                            │  WEB_HOST → web:3000                        │
                            │  API_HOST → identity-access:4000            │
                            └──────────┬──────────────────────┬───────────┘
                                       │                      │
                     ┌─────────────────▼────────┐   ┌─────────▼──────────────────┐
                     │   Next.js 15 (web)      │   │   NestJS 12 API           │
                     │   React 19 · Tailwind   │   │   Prisma 7 · class-val   │
                     │                         │   │                          │
                     │  SiteSearch  (header)   │   │  ┌────────────────────┐  │
                     │  SearchSuggestions      │   │  │ PeopleController   │  │
                     │   (250 ms typeahead)    │   │  │ GET /api/search    │  │
                     │  /search (3 tabs)       │   │  │ GET /api/search/   │  │
                     │                         │   │  │   suggest         │  │
                     │                         │   │  │      ↓            │  │
                     │                         │   │  │ SearchService     │  │
                     │                         │   │  │  people│orgs│posts│  │
                     │                         │   │  │  (lower() LIKE)   │  │
                     │                         │   │  └────────────────────┘  │
                     └─────────────────────────┘   └───┬──────────┬──────────┘
                                                      │          │
                                       ┌──────────────▼──┐  ┌────▼────────────────┐
                                       │  PostgreSQL 16  │  │  MongoDB 7.0.43     │
                                       │  34 tables      │  │  notifications ONLY  │
                                       │  pg_trgm GIN    │  │  TTL 60d · keyset    │
                                       │  source of      │  │  user_event_unique  │
                                       │  truth          │  └─────────────────────┘
                                       └────────┬────────┘
                                                │
                              ┌─────────────────▼──────────────────┐
                              │  Redis 7                           │
                              │  session:<userId> (authoritative)  │
                              │  rate limits · socket adapter      │
                              │  notif:* counters                  │
                              └────────────────────────────────────┘

  IN-PROCESS WORKERS (setInterval inside the API container — no broker):
    mail-worker      → email_outbox        (SKIP LOCKED, 16.8 ms)
    alert-worker    → alert_match_jobs    (SKIP LOCKED, 5.2 ms)
    org-fanout-worker→ org_fanout_jobs     (646 rows/s, unique event_id)
    device-retention · notification-retention · attachment-cleanup

  DECLARED BUT UNUSED:
    typesense/typesense:28.0 — docker-compose.yml only; one code comment;
                             absent from the staging compose; never deployed.

  NOT PRESENT ANYWHERE:
    monitoring · APM · tracing · log aggregation · backup scripts
    a search engine · a message broker · a production environment
```

---

# 2. Existing search implementation

## 2.1 Search APIs and endpoints

| Endpoint | Purpose | Auth | Rate limit | Tag |
| --- | --- | --- | --- | --- |
| `GET /api/search/suggest?q=` | Typeahead. `{people[], orgs[], posts[]}`, **4 per kind** (`SUGGEST_PER_KIND`). | Session required | `RATE_LIMITS.SEARCH` 120/min | [V] |
| `GET /api/search?q=&kind=&school=&org=&city=&cursor=&limit=` | Results. `kind` ∈ `people`\|`posts`\|`orgs`. `limit` 1–30. | Session required | Same bucket | [V] |

Both live on `PeopleController` and delegate to one `SearchService`. The class comment states the intent: *"behind this one class so the engine can change (Typesense is the later option) without touching the controller or the web."* **[V]**

**Validation** (`SearchQueryDto` / `SuggestQueryDto`): `q` ≤200 chars; `kind` enum; `school`/`org`/`city` ≤80; `cursor` ≤400; `limit` integer 1–30. **[V]**

## 2.2 Autocomplete and suggestion APIs

**One endpoint: `/api/search/suggest`.** It returns the same three kinds as the results page, capped at 4 each. The frontend calls it with a **250 ms debounce** and merges the kinds with `flattenSuggestions` into one flat list so the arrow keys walk them continuously. **[V]**

**What the typeahead does not do:** no location suggestions, no institution suggestions, no skill suggestions, no match highlighting, no "did you mean", no recent searches, no zero-result fallback. **[V]**

## 2.3 Search service and repository implementations

**There is no repository layer.** No `repository/` directory, no `*Repository` class, no DAO layer. **[V]**

**There are three independent search implementations, using three different SQL dialects:** **[V]**

| # | Location | Technique | Uses the trigram indexes? | Consumer |
| --- | --- | --- | --- | --- |
| 1 | `people/search.service.ts` | Raw `$queryRaw` + `lower(col) LIKE` | **Yes** | Global search + typeahead |
| 2 | `affiliations/affiliations.service.ts::searchPages` | Raw `$queryRaw` + `lower(name) LIKE` | **Yes** | Org/institution profile picker |
| 3 | `alerts/alerts.service.ts::lookup` | Prisma `contains, mode:'insensitive'` → `ILIKE` on the **raw** column | **No** | Alert builder picker (≤8 rows) |

Path 3 is the notable one. `affiliations.service.ts` documents it explicitly: *"lower(name) LIKE, not Prisma's `contains, mode: 'insensitive'` (ILIKE on the raw column): the trigram indexes are on lower(name) WHERE deleted_at IS NULL, and only this form of the predicate can use them."* **The alert picker therefore scans; the affiliations picker indexes.** **[V]**

A fourth path, `alerts/places.ts::resolvePlace`, matches a place name against a hard-coded list — not a SQL search, but the same "match a user's typed string to a known thing" problem. **[V]**

## 2.4 Database queries and aggregation pipelines

**PostgreSQL:** three hand-written `$queryRaw` statements in `search.service.ts` (people, orgs, posts), each shaped around a trigram index. **[V]**

**MongoDB: zero aggregation pipelines.** The notification store uses `find().sort({created_at:-1,_id:-1}).limit(n)`. No `$match`, no `$facet`, no `$search`, no `$text`. **[V]**

**The post search is a deliberate two-step, documented in the code and measured:** **[V]**

```
Step 1 — always runs:
  Read the newest POST_SEARCH_WINDOW (20,000) published posts from
  posts_search_recent_title_idx (published_at DESC, id DESC) INCLUDE (title),
  index-only, 0 heap fetches. Then filter lower(title) LIKE '%term%'.

Step 2 — runs only if step 1 returned fewer than a page:
  The term is rare, so the trigram index finds every match. The candidates go
  in a MATERIALIZED CTE so the planner cannot choose the feed walk again.
```

## 2.5 Existing indexes

**All five search indexes are `pg_trgm` GIN, partial:** **[V]**

| Index | Definition |
| --- | --- |
| `users_search_name_trgm_idx` | `gin (lower(full_name) gin_trgm_ops) WHERE deleted_at IS NULL AND account_type='individual'` |
| `users_search_username_trgm_idx` | `gin (username gin_trgm_ops) WHERE deleted_at IS NULL AND account_type='individual'` — **on the raw column**, matching the raw-column predicate `u.username LIKE $like`. All 16 local and all 289,140 scale usernames are stored lower-case, so the match is correct and the index is used. **[V]** |
| `organizations_search_name_trgm_idx` | `gin (lower(legal_name) gin_trgm_ops) WHERE deleted_at IS NULL` |
| `institutions_search_name_trgm_idx` | `gin (lower(name) gin_trgm_ops) WHERE deleted_at IS NULL` |
| `posts_search_title_trgm_idx` | `gin (lower(title) gin_trgm_ops) WHERE status='published' AND deleted_at IS NULL` |

Plus `posts_search_recent_title_idx` — btree `(published_at DESC, id DESC) INCLUDE (title)`, same partial predicate, **56 MB per 1M posts**. **[V]**

**Two indexes that do not exist, and should:** **[V]**

- **No trigram index on `user_education.institution_name`.** It has only btrees on `user_id`, `institution_id` and a partial unique on `verified_email_hash`.
- **No trigram index on `user_employment.organisation_name`.** Same shape.

**Consequence:** the People tab's "college" and "organisation" filters run `lower(e.institution_name) LIKE '%x%'` and `lower(e.organisation_name) LIKE '%x%'` against **unindexed columns**. Every filtered people search therefore cannot use a trigram index for the filter predicate. **This is the one known-unmeasured search path with a known structural defect**, and it is a Phase-1 quick win that needs no engine at all. **[R]**

## 2.6 Search filters and sorting

| Kind | Filters | Sorting |
| --- | --- | --- |
| People | `school`, `org`, `city` — all free-text `LIKE`, all `EXISTS` subqueries. | `rank, lower(full_name), user_id` where `rank = 0` if `lower(full_name)` or `username` starts with the term, else `1`. **Prefix-first, then alphabetical.** |
| Organisations | None. | Same `rank` shape, over a `UNION ALL` of `organizations` and `institutions`. |
| Posts | None. | **`published_at DESC, id DESC` — recency only. No relevance term at all.** |

**Sorting the user can change: none.** There is no sort parameter anywhere in `SearchQueryDto`. **[V]**

**Filters the data supports but search does not expose:** `organizations.org_type` (startup\|sme\|enterprise\|government\|ngo\|incubator\|industry_body\|other), `organizations.verified`, `organizations.industry`, `institutions.type`, `institutions.verified`, `posts.post_type` (15 codes), `posts.published_at` range, `posts.account_type`/`account_id` (author or organisation), `users.skills`. **[V]**

## 2.7 Pagination strategy

**Keyset (cursor) pagination throughout. No `OFFSET` anywhere.** **[V]**

| Kind | Cursor contents | Encoding |
| --- | --- | --- |
| People / Orgs | `rank`, `lower(name)`, `uuid` | base64url of the parts joined by `\u0001` |
| Posts | `published_at` (ISO), `uuid` | same |

The cursor is validated on decode: a regex on the rank (`/^[01]$/`), a UUID regex on the id, and a 300-character cap per part. A malformed cursor raises `BadRequestException('Invalid cursor')`. `limit` is clamped to 1–30. **[V]**

**Pagination is a hard total order** — that property must survive any engine migration, because a floating-point relevance score with ties cannot be keyset-paged without a stable tiebreaker. **[R]**

## 2.8 Debouncing and caching

**Debouncing:** 250 ms, client-side, in `SearchSuggestions.tsx`. **[V]**

**Caching:** **there is none.** No response cache, no query cache, no memoisation of any kind in front of a search endpoint. The Redis instance holds no search keys. **[V]**

**A design consequence worth noting:** the typeahead and the results page share one 120/min bucket, because *"typing fires a call per pause"*. A 250 ms debounce over a 20-character query can legitimately fire ~80 calls. **[V]**

## 2.9 Search result ranking and relevance logic

| Kind | Ranking | Assessment |
| --- | --- | --- |
| People | Prefix-first, then `lower(full_name)`, then `user_id`. | **Prefix bias only.** "rob" ranks every "Robert…" above a "Bhar…", and matches inside a word score the same as matches at the start. No term frequency, no field weighting, no proximity, no popularity. **[V]** |
| Organisations | Same. | Same. **[V]** |
| Posts | `published_at DESC, id DESC`. | **Recency only.** A post whose title matches the query exactly but is a year old is invisible below newer posts that do not match at all. **[V]** |

**What does not exist at all:** typo tolerance, synonyms or aliases, field weighting, term-frequency scoring, proximity scoring, popularity boosting, "did you mean", language detection, stemming, phonetic matching. **[V]**

**The two that matter most for I2HUB's audience:** "Trichy" does not match "Tiruchirappalli"; "NIT Trichy" does not match "National Institute of Technology Tiruchirappalli". **[V]**

## 2.10 Search permissions and visibility checks

**People** — the full predicate, verbatim from `search.service.ts`: **[V]**

```sql
WHERE u.deleted_at IS NULL
  AND u.account_type = 'individual'
  AND u.account_state = 'active'
  AND u.visibility = 'public'
  AND u.allow_alert_matching
  AND u.user_id <> $viewer
  AND (lower(u.full_name) LIKE $like OR u.username LIKE $like)
  AND NOT EXISTS (
    SELECT 1 FROM user_connections b
     WHERE b.status = 'blocked'
       AND ((b.requester_id = u.user_id AND b.addressee_id = $viewer)
         OR (b.requester_id = $viewer AND b.addressee_id = u.user_id)))
```

**Posts** — `status='published' AND deleted_at IS NULL`, plus the same bidirectional block exclusion on `p.author_id`. The author's own `visibility` is **not** consulted. **[V]**

**Organisations / institutions** — `deleted_at IS NULL AND status='approved' AND slug IS NOT NULL` (i.e. only entities that have a public page). **[V]**

**Three observations:** **[R]**

1. `visibility='public'` is the only visibility the search path honours. A `custom`-visibility person is invisible in search **even to people permitted to see their profile** — stricter than the profile view itself.
2. Block state is enforced **inside the search query**, not as a separate step. This is correct but means it is coupled to the SQL — an engine migration must re-apply it explicitly.
3. There is **no organisation-membership restriction** on search. Any approved organisation with a page is findable by anyone.

## 2.11 Search-related frontend components

Covered in §1.1. The reusable pieces worth naming for any future work: **[V]**

| Reusable thing | Where | Why it helps |
| --- | --- | --- |
| `searchHref(query)` | `SiteSearch.tsx` | One function so the bar and the page can never disagree about where a query goes. |
| `flattenSuggestions(data)` | `SearchSuggestions.tsx` | A pure function that merges kinds into one flat, ordered list. **Unit-testable without a DOM.** |
| `postTypeLabel(code)` | `lib/posts/types.ts` | The 15-category label map — already the de-facto category vocabulary. |
| `personaMeta(role)` | shared | Icon + label for a persona, used in the panel and the public profile. |
| `SearchQueryDto` / `SuggestQueryDto` | backend | The validation boundary. Changing the API means changing these. |
| `likePattern(raw)` | `search.service.ts` | The normalisation + escaping boundary — 2–80 chars, whitespace collapsed, lower-cased, `\`/`%`/`_` escaped. |

## 2.12 What works, what is incomplete, what needs improvement

**Works well (and is measured to work):** **[V]**

- People search at 15–33.5 ms on 289k users with block exclusion.
- The post-search window strategy: 61 s → 2.5–31.7 ms.
- Keyset pagination everywhere, with a stable total order.
- Parameterised SQL everywhere, with a test that bans the unsafe forms.
- A single rate-limit bucket that stops one person from hammering both endpoints.
- The `SearchService` seam — the code was written with the engine change in mind.

**Incomplete:** **[V]**

- Post relevance is recency only. There is no "most relevant" mode at all.
- No typo tolerance, no synonyms, no aliases.
- The people `school`/`org` filters are unindexed.
- `visibility='custom'` people are unreachable in search.
- `users.username` is searched but `users.location` is matched as free text, and `users.skills` is not searched at all.
- No organisation-type, institution-type, verified, date-range or post-category filters, despite the columns existing.
- No search caching of any kind.
- The typeahead and the results page have **different capabilities** — the typeahead cannot filter, the results page cannot suggest.

**Needs improvement, in priority order:** **[R]**

1. **Data before engine.** The institution and location master directories (§3.4, §3.5) — without them, relevance work has nothing to rank.
2. **The two missing trigram indexes** — a day of work, no new infrastructure, removes a known defect.
3. **Relevance** — needs an engine, or `ts_rank` + a custom scoring layer.
4. **A single search abstraction** so the three SQL dialects stop drifting apart.
5. **Telemetry** — nothing can be sized or tuned blind.

---

# 3. Database and data ownership

> This section is the core of the brief. Every row below was read from the Prisma schema, a live database, or the running code. **No entity was assumed to be in a particular database.**

## 3.1 The ownership matrix

### 3.1.1 Users and profiles

| Information | Details |
| --- | --- |
| **Entity** | User / profile |
| **Database** | PostgreSQL |
| **Table** | `users` |
| **Primary identifier** | `user_id` (UUID) |
| **Display name** | `full_name` (also `first_name`, `last_name`); `username` (unique) is the handle |
| **Searchable fields** | `full_name`, `username` — **and only these two.** Not `location`, not `skills`, not `bio`, not `first_name`/`last_name`. |
| **Relationships** | `user_education`, `user_employment`, `user_connections`, `org_follows`, `org_members`, `institution_members`, `user_devices`, `user_resumes`, `posts` (author), `post_comments`, `notification_rules`, `notification_preferences`. `institution_id` (nullable FK → `institutions`) and `account_role` (`String[]` personas). |
| **Visibility rules** | `deleted_at IS NULL`, `account_type='individual'`, `account_state='active'`, `visibility='public'`, `allow_alert_matching`, `user_id <> viewer`, and no block in either direction. |
| **Indexes** | `users_search_name_trgm_idx` (GIN `lower(full_name)`, partial), `users_search_username_trgm_idx` (GIN `username`, partial), `users_username_key` UNIQUE, `users_email_key` UNIQUE, `users_phone_key` UNIQUE, `users_oauth_sub_key` UNIQUE, `users_institution_id_idx`. |
| **Approximate records** | **16** local · **289,140** scale · **19** staging · production **[U]** |

**Data quality:** `location` is free text with **inconsistent spacing** — the local set contains both `Trichy,TamilNadu` and `Trichy , Tamil Nadu`. The panel already works around it with `location.replace(/\s*,\s*/, ", ")`. `skills` is a `varchar[]` with no taxonomy. `bio` is free text. `visibility_people` holds usernames, not ids. **[V]**

### 3.1.2 Educational institutions

| Information | Details |
| --- | --- |
| **Entity** | Educational institution |
| **Database** | PostgreSQL |
| **Tables** | `recognised_institutions` (the canonical master) · `institutions` (a claimed page) · `institution_departments` · `institution_members` |
| **Primary identifier** | `recognised_institutions.id` (UUID) · `institutions.institution_id` (UUID) |
| **Display name** | `name` (both tables) |
| **Searchable fields** | `institutions.name` **only.** `recognised_institutions` is **not searched at all** — it has no search index and is not in the search union. |
| **Relationships** | `recognised_institutions.claimed_institution_id` → `institutions` (UNIQUE, "one canonical record, many claimed pages"); `institutions.recognised_id` → `recognised_institutions`; `institution_members` (role, status, designation); `institution_departments` (unique on `institution_id, code`); `user_education.institution_id`; `user_employment.institution_id`; `users.institution_id`. |
| **Visibility rules** | `deleted_at IS NULL AND status='approved' AND slug IS NOT NULL`. `institutions.status` is CHECK-constrained to `pending_approval\|approved\|rejected\|suspended`. |
| **Indexes** | `institutions_search_name_trgm_idx` (GIN `lower(name)`, partial `WHERE deleted_at IS NULL`); `institutions_slug_key` UNIQUE; `institutions_domain_key` UNIQUE on `lower(domain)` where not deleted; `recognised_institutions_normalised_name_key` UNIQUE; `recognised_institutions_claimed_institution_id_key` UNIQUE. |
| **Approximate records** | `institutions`: **3** local · **0** scale · `recognised_institutions`: **0** everywhere · `institution_departments`: 0 · `institution_members`: 3 local, **0** scale |

**This is the single most important row in the matrix.** The master directory **exists and is empty**. `recognised_institutions` already has the right shape for a canonical directory — `normalised_name` UNIQUE (the dedupe key), `domain`, `city`, `type`, `source` (provenance), `claimed_institution_id` (the claim flow) — but it is **missing `state`, `district`, `lat`, `lng`, an external source id, a verification flag, and any alias table**. `institutions.type` is free-form `VarChar(30)` with **no CHECK constraint**, unlike `status`. **[V]**

### 3.1.3 Employment and organisations

| Information | Details |
| --- | --- |
| **Entity** | Organisation · Employment |
| **Database** | PostgreSQL |
| **Tables** | `organizations` · `user_employment` · `org_members` · `org_affiliations` · `org_follows` |
| **Primary identifier** | `organizations.id` (UUID) · `user_employment.id` (UUID) |
| **Display name** | `organizations.legal_name` · the employment's organisation name is `user_employment.organisation_name` (free text) |
| **Searchable fields** | `organizations.legal_name` **only.** Not `tagline`, `about`, `mission`, `offerings`, `industry`, `domain`, `website`. `user_employment.title` and `.projects` are **not searched**. |
| **Relationships** | `org_members` (role, status; unique on `org_id,user_id`; partial unique for one active admin) · `org_follows` (unique on `user_id, org_id`) · `org_affiliations` (account_type, account_id, user_id, relation, title, current, is_public, listable_from) · `user_employment.organization_id` / `.institution_id` · `posts.account_type/account_id` when an organisation posts. |
| **Visibility rules** | `deleted_at IS NULL AND status='approved' AND slug IS NOT NULL`. `org_type` is CHECK-constrained to a fixed vocabulary. `organizations.verified` is a boolean, returned in search results but **not usable as a filter**. |
| **Indexes** | `organizations_search_name_trgm_idx` (GIN `lower(legal_name)`, partial `WHERE deleted_at IS NULL`); `organizations_slug_key` UNIQUE; `organizations_domain_key` UNIQUE on `lower(domain)` where not deleted. `org_follows_user_id_org_id_key` UNIQUE, `org_follows_org_id_idx`. `org_affiliations_pkey` UNIQUE `(account_type, account_id, user_id)` + 3 query indexes. `user_employment` has btrees on `user_id`, `organization_id`, `institution_id` and a partial unique on `verified_email_hash` — **no index on `organisation_name`**. |
| **Approximate records** | `organizations`: **5** local · **3** scale · `user_employment`: 4 local · **0** scale · `org_follows`: **150,000** scale · `org_members`: 2 local, 0 scale · `org_affiliations`: 0 |

**The gap:** `organizations` has `city` and `pincode` but **no `state` column** (unlike `institutions`, which has one). So an organisation in Tiruchirappalli, Tamil Nadu cannot be filtered by state, and there is no way to join organisations to a location hierarchy. **[V]**

**Employment data quality, from the 4 local rows:** `organisation_name` carries the **same organisation under three spellings** — `CredoPay Technology Services PVT LTD.`, `CREDOPAY TECHNOLOGY SERVICES PVT. LTD.` and `Chennai, India` (a *location* in the organisation-name field). One row's `organisation_name` is `Bangalore` — again a location, not an organisation. `organization_id` is null on every row. **[V]**

### 3.1.4 Locations

| Information | Details |
| --- | --- |
| **Entity** | Location / place |
| **Database** | **None.** |
| **Table / collection** | **Does not exist.** |
| **Primary identifier** | n/a |
| **Display name** | n/a |
| **Searchable fields** | n/a |
| **Relationships** | n/a |
| **Visibility rules** | n/a |
| **Indexes** | n/a — **no geospatial index of any kind; `postgis` is not installed** |
| **Approximate records** | **0 canonical records.** Location facts live in: `users.location` (free text), `organizations.city` + `.pincode` (free text), `institutions.city` + `.state` + `.pincode`, and a **TypeScript literal** in `backend/src/alerts/places.ts`. |

**The TypeScript literal, in full:** **[V]**

| Asset | Content |
| --- | --- |
| `STATES` | **36** states and union territories, each with abbreviation aliases (`tamil nadu` → `tamilnadu`, `tn`; `odisha` → `orissa`; `uttarakhand` → `uttaranchal`; `puducherry` → `pondicherry`, `pondy`; `jammu and kashmir` → `jammu & kashmir`, `j&k`). |
| `CITIES_BY_STATE` | **33** states with city lists; **262** city names + aliases in total (`trichy` → `tiruchirappalli`; `bengaluru` → `bangalore`, `blr`; `mumbai` → `bombay`; `ahmedabad`; `hyderabad` → `secunderabad`; …). |
| `CITY_COORDS` | **63** cities with `[lat, lng]`. |
| Functions | `resolvePlace(text)` → `{city, state}`; `resolvePlaceWithCoords`; `coordsFor(city)`; `distanceKm(a,b)` (haversine); `citiesWithin(city, radiusKm)`; `knownCity`; `stateOf`. |

**This module is used by exactly two consumers** — `alert-conditions.ts` (the `near:` alert condition) and `alert-matcher.service.ts` (resolving a post's location) — **and by nobody in the search path.** **[V]**

**Consequence:** searching "Trichy" in the People tab matches `users.location LIKE '%trichy%'`, which **misses anyone whose location is written "Tiruchirappalli"** and **falsely matches "Chennai Gate, Old Delhi"**. Both the alias table and the coordinates already exist — in the wrong place, in the wrong format. **[V]**

### 3.1.5 Posts and community content

| Information | Details |
| --- | --- |
| **Entity** | Post (and its content graph) |
| **Database** | PostgreSQL |
| **Tables** | `posts` · `post_comments` · `post_likes` · `post_reshares` · `post_stats` · `post_attachments` |
| **Primary identifier** | `posts.id` (UUID) |
| **Display name** | `posts.title` (VarChar 255, **nullable**) |
| **Searchable fields** | `posts.title` **only.** `posts.body`, `posts.details` (the JSON blob holding type-specific fields), `post_comments.body`, `post_attachments` metadata — **none of them are searched.** |
| **Relationships** | `posts.author_id` → `users`; `posts.account_type`/`account_id` → a person, organisation **or** institution (the author is separate from the owning account); `post_comments.post_id` + `.author_id`; `post_likes`, `post_reshares` (both unique on `post_id,user_id`); `post_stats` (denormalised counters, maintained by DB triggers); `post_attachments` (unique on `post_id, storage_ref`); `alert_matches.post_id`; `org_fanout_jobs.post_id`; `credit_ledger.post_id`. |
| **Visibility rules** | `status='published' AND deleted_at IS NULL`, plus bidirectional block exclusion on the author. The author's own `visibility` is **not** consulted. |
| **Indexes** | `posts_search_title_trgm_idx` (GIN `lower(title)`, partial); `posts_search_recent_title_idx` (btree `(published_at DESC, id DESC) INCLUDE (title)`, partial, 56 MB/1M); `posts_feed_published_idx`; `posts_author_published_idx`; `posts_type_published_idx` (`post_type, published_at DESC`); `posts_account_published_idx`; `posts_account_status_idx`; `posts_account_type_account_id_status_idx`. `post_comments_post_id_created_at_idx`, `post_comments_author_created_idx`. `post_likes_pkey` / `post_reshares_pkey` (composite). `post_stats_pkey`. |
| **Approximate records** | `posts`: **36** local · **1,000,007** scale · `post_comments`: **800,000** scale · `post_likes`: **4,000,000** scale · `post_reshares`: **200,000** scale · `post_stats`: **1,000,000** scale · `post_attachments`: **0** scale |

**`post_type` is the category vocabulary — 15 codes, no table:** `ug_stem_project`, `pg_project`, `thesis`, `research_paper`, `startup_idea`, `startup_venture`, `internship_opening`, `job_opening`, `freelance_gig`, `problem_statement`, `hackathon`, `challenge_competition`, `funding_opportunity`, `lab_resource`, `mentor_opportunity`. The label map lives in `frontend/src/lib/posts/types.ts`; the codes are stored in `posts.post_type` (`VarChar(40)`). **There is no `categories` table and no `post_categories` join.** **[V]**

**Note for §5.7:** five of these fifteen types **are** jobs and opportunities — `job_opening`, `internship_opening`, `freelance_gig`, `funding_opportunity`, `mentor_opportunity`. The brief calls jobs "future"; **they already exist as post types and are already filterable in the data** — they are simply not exposed as a search filter. **[V]**

**`posts.version`** is an `Int` bumped by a DB trigger on every update — **a ready-made ordering token for an out-of-order-safe indexer.** **[V]**

### 3.1.6 Skills and categories

| Information | Details |
| --- | --- |
| **Entity** | Skill · Category |
| **Database** | **None** — no table, no collection. |
| **Table / collection** | **Does not exist.** |
| **Primary identifier** | n/a |
| **Display name** | n/a |
| **Searchable fields** | n/a |
| **Relationships** | n/a |
| **Visibility rules** | n/a |
| **Indexes** | n/a |
| **Approximate records** | **0 canonical records.** Skills exist as `users.skills` (`varchar[]`, unnormalised). Categories exist only as the `post_type` string on `posts`. |

**But the vocabulary is already written** — in TypeScript, not in the database: `frontend/src/app/profile-setup/skillCatalog.ts`. **[V]**

| Property | Finding |
| --- | --- |
| Structure | `SKILL_GROUPS`: an array of `{domain, aliases[], skills[]}` — "Software & IT", and other domains, because "the platform serves every domain, not only software". |
| Size | Groups with **aliases** as well as skills — the aliases are a ready-made synonym list. |
| Delivery | "No network call is involved: the list is small enough to ship with the app, so suggestions work instantly and offline." |
| Status | "Skills are still saved as free text — this catalogue only powers the suggestions, so a person is never blocked from adding a skill it does not know." |
| Key consequence | **This catalogue is the closest thing I2HUB has to a skills master, and it is the single best candidate to move into a `skills` table.** It already has domains, aliases and a grouping structure. **[R]** |

### 3.1.7 Notifications

| Information | Details |
| --- | --- |
| **Entity** | Notification |
| **Database** | **MongoDB** |
| **Collection** | `notifications` (in database `iihub`) |
| **Primary identifier** | `_id` (UUID) |
| **Display name** | `payload.title` |
| **Searchable fields** | **None.** `payload.body` is a human string; there is no text index and no search surface over notifications. |
| **Relationships** | `user_id` → the recipient (PostgreSQL `users`); `actor_id` → who caused it; `entity_type` + `entity_id` → what it is about (`post`, …); `event_id` → idempotency key. |
| **Visibility rules** | Only the recipient's own notifications are readable (`user_id` filter on every query). Soft-deleted via `deleted_at`. |
| **Indexes** | `user_event_unique` UNIQUE `{user_id,event_id}`; `user_list` `{user_id, deleted_at, created_at:-1, _id:-1}`; `user_unread` `{user_id, read_status, deleted_at}`; `actor` `{actor_id}`; `retention_ttl` TTL 60 days. |
| **Approximate records** | **55** local · **1,000,000** scale · the `iihub_scale` Mongo database is **311,640 KB (~304 MB)** |

**A search over notifications is not a requirement today.** But `payload.body` is a stored human string, and if notification search is ever wanted it is the one place in the stack where MongoDB's new `$search` would apply without a schema change. **[R]**

### 3.1.8 Messages and conversations

| Information | Details |
| --- | --- |
| **Entity** | Message · Conversation |
| **Database** | **None.** |
| **Table / collection** | **Does not exist.** |
| **Primary identifier** | n/a |
| **Display name** | n/a |
| **Searchable fields** | n/a |
| **Relationships** | n/a |
| **Visibility rules** | n/a |
| **Indexes** | n/a |
| **Approximate records | **0** |

**Verified:** there is no `message`, `conversation`, `thread`, `chat` or `dm` model in the Prisma schema, no collection in MongoDB, and no module in the codebase. **Direct messaging is specified but not built** — `docs/features/direct-messaging-spec.md` exists in the working tree as an **untracked draft** (the other session's work), not as code. **[V]**

**This matters for the plan:** if messaging is on the roadmap, its search requirements are unknown, and it may arrive in MongoDB, which would change the §6 answer. **See §11 Q30.**

### 3.1.9 Peer reviews

| Information | Details |
| --- | --- |
| **Entity** | Peer review / comment |
| **Database** | PostgreSQL |
| **Table** | `post_comments` |
| **Primary identifier** | `id` (UUID) |
| **Display name** | **None.** There is no title or subject field. |
| **Searchable fields** | **None.** `body` (`VarChar(1000)`) is **not searched**. |
| **Relationships** | `post_id` → `posts` (cascade delete); `author_id` → `users`. |
| **Visibility rules** | `deleted_at IS NULL`. Comments inherit the post's visibility by virtue of being attached to it; **no independent permission check exists.** |
| **Indexes** | `post_comments_post_id_created_at_idx`; `post_comments_author_created_idx` (partial `WHERE deleted_at IS NULL`). |
| **Approximate records** | **3** local · **800,000** scale |

**Important distinction:** the UI calls these "reviews" (`post_stats.comments` renders as "reviews"), but the schema has **no rubric, no rating, no subject and no title**. A comment is a flat body string under a post. **"Peer review" as a product concept — a rated, titled, subject-scoped assessment of a person or a project — does not exist.** Whether comments should become searchable, and whether they are the right host for "peer reviews", is a product decision: **§11 Q24.** **[V]** on the schema, **[R]** on the framing.

### 3.1.10 System logs

| Information | Details |
| --- | --- |
| **Entity** | Audit log |
| **Database** | PostgreSQL |
| **Table** | `audit_log` |
| **Primary identifier** | `id` (UUID) |
| **Display name** | **None.** |
| **Searchable fields** | **None — and it must stay that way.** The audit log records actions, actors and sessions. It is deliberately not a search surface. |
| **Relationships** | `actor_id` → `users`; `entity_id`; `session_id`; `timestamp`. |
| **Visibility rules** | Platform-admin only. **Never indexed for search, never exposed in a public result.** |
| **Indexes** | `audit_log_actor_idx (actor_id, timestamp DESC)`; `audit_log_session_id_timestamp_idx`; `audit_log_entity_id_timestamp_idx`. |
| **Approximate records** | **310** local · **2,050,000** scale |

**A separate operational log exists** — NestJS `Logger` output to stdout, which the container's log driver collects. **It is not aggregated, not queryable, and not shipped anywhere.** **[V]**

### 3.1.11 Other searchable entities

| Entity | Database | Table | Primary id | Display name | Searchable today | Visibility | Key indexes | Records |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Alert rule** | PG | `notification_rules` | `id` | `name` | **No** — but `original_query` and `conditions` (JSON) hold the user's typed query, and `notification_rule_anchors (facet, value)` is a **keyword inverted index** | Owner only | `notification_rules_user_id_idx`, `notification_rules_user_active_idx` (partial) | 8 local · **1,150,000** scale |
| **Alert match** | PG | `alert_matches` | `id` | n/a | No | Owner only | `alert_matches_rule_post_key` UNIQUE `(rule_id, post_id)`, `alert_matches_user_idx` | 520,000 scale |
| **Connection** | PG | `user_connections` | `id` | n/a (relational) | No | Private | `user_connections_pair_key` UNIQUE on `LEAST/GREATEST(requester,addressee)` — one row per pair whichever side asked first | **1,162,050** scale |
| **Org follow** | PG | `org_follows` | `id` | n/a | No | Private | `org_follows_user_id_org_id_key` UNIQUE | 150,000 scale |
| **Org affiliation** | PG | `org_affiliations` | `(account_type, account_id, user_id)` | `title` | No | `is_public` + `listable_from` | `org_affiliations_people_idx` (partial, `WHERE is_public AND listable_from IS NOT NULL`) | 0 |
| **Account stats** | PG | `account_stats`, `account_daily_stats` | `(account_type, account_id[, day])` | n/a | No | n/a | PK | 100,007 / **1,354,009** scale |
| **Resume** | PG | `user_resumes` | `user_id` | `file_name` | No | Owner only | PK | 0 |
| **Device** | PG | `user_devices` | `device_id` | `label` | No | Owner only | `user_devices_user_id_last_seen_at_idx` | 0 |
| **Credit ledger** | PG | `credit_ledger` | `id` | n/a | No | Owner only | `credit_ledger_one_publish_debit_key` UNIQUE partial | 0 |
| **Platform admin** | PG | `platform_admins` | `id` | `full_name`, `email` | No | Admin only | `platform_admins_email_key` UNIQUE | 1 local · 0 scale |

**`account_daily_stats` is a 1.35M-row table that already records per-account per-day activity.** It is the closest thing to a usage-time series in the system — and it is **not** connected to search. It is, however, the natural place to hang a "searches per day" counter later. **[V]**

## 3.2 The full PostgreSQL table inventory

34 tables, grouped by purpose: **[V]**

| Group | Tables |
| --- | --- |
| Identity & people | `users`, `user_devices`, `user_resumes`, `user_connections` |
| Institutions | `institutions`, `recognised_institutions`, `institution_departments`, `institution_members` |
| Organisations | `organizations`, `org_members`, `org_follows`, `org_affiliations`, `affiliation_removals` |
| Content | `posts`, `post_comments`, `post_likes`, `post_reshares`, `post_stats`, `post_attachments` |
| Profile history | `user_education`, `user_employment` |
| Alerts & notifications | `notification_rules`, `notification_rule_anchors`, `notification_preferences`, `alert_matches`, `alert_match_jobs`, `email_outbox` |
| Jobs (queues) | `org_fanout_jobs` |
| Money | `credit_ledger` |
| Stats & audit | `account_stats`, `account_daily_stats`, `audit_log` |
| Admin | `platform_admins` |
| Prisma | `_prisma_migrations` |

## 3.3 The full MongoDB collection inventory

`notifications` (55 / 1,000,000), `migrations` (1), `meta` (1, scale only). **That is all.** **[V]**

## 3.4 Entities that do not exist anywhere

| Entity | Status | Where it would have to come from |
| --- | --- | --- |
| **Location master** | Does not exist | A new `locations` table; UDISE+/AISHE/LGD/pincode/OSM |
| **Skill master** | Does not exist | Migrate `skillCatalog.ts` into a `skills` table |
| **Category master** | Does not exist | `post_type`'s 15 codes, formalised |
| **Messages / conversations** | Does not exist | Not built; spec only |
| **Peer review (rated, subject-scoped)** | Does not exist | `post_comments` is the nearest thing |
| **Job / opportunity** | **Exists as 5 post types** | Not a future entity — it is already data |
| **Notification preferences in Mongo** | No — deliberately in PostgreSQL | Per the ADR |

---

# 4. Searchable data and relationships

## 4.1 How the entities connect

```
        users ──┬── user_education ──(institution_name FREE TEXT)──┐
                │        (institution_id FK exists, 0/4 populated)  │
                │                                                  ▼
                │                                         institutions  ──── recognised_institutions
                │                                          (3 rows)              (0 rows, THE MASTER)
                │                                               │
                ├── user_employment ──(organisation_name FREE TEXT)──┐
                │        (organization_id FK exists, 0 populated)     │
                │                                                    ▼
                ├── org_members ──────────────────────────── organizations  (5 rows)
                ├── org_follows ────────────────────────────   (city + pincode, NO state)
                ├── org_affiliations ───────────────────────
                ├── user_connections  ◄── the block list, the search gate
                ├── posts (author_id) ── account_type/account_id ──► a person OR an org OR an institution
                │      └── post_type = one of 15 category codes
                ├── user_resumes, user_devices, notification_rules
                └── users.skills  (varchar[], no master)
                      users.location (FREE TEXT, inconsistent spacing)
                      users.institution_id (FK exists, 0 populated)

        MongoDB:  notifications  (user_id, actor_id, entity_type/entity_id)
        Nowhere:   locations · skills master · categories master · messages
```

## 4.2 The five relationship questions, answered directly

**How is a user's college stored?**
As **free text** in `user_education.institution_name` (`VarChar`, not null). The table also has an `institution_id` FK to `institutions` — **and 0 of the 4 local rows have it set.** The scale database has **1** `user_education` row in total. `users.institution_id` (a nullable FK, indexed) is **also 0 populated**. **[V]**

**Is the institution name free text or linked to a canonical institution ID?**
**Free text today.** But the plumbing for canonical linking is **already in place and unused**: `recognised_institutions.normalised_name` is UNIQUE (the dedupe key), `recognised_institutions.claimed_institution_id` is UNIQUE (one canonical record, many claimed pages), and `institutions.recognised_id` points back. **The master directory was designed for this and never populated.** **[V]**

**Can multiple users belong to the same institution?**
**Yes, by design** — `user_education.user_id` is a plain FK with no uniqueness on the institution side, so N users → 1 institution is the expected shape. The `institutions` table would become the join point once `institution_id` is populated. **[V]**

**How are organisation names associated with profiles?**
**Three overlapping, all-inconsistent mechanisms:** **[V]**

1. `user_employment.organisation_name` — free text. `organization_id` FK exists, **0 populated**.
2. `org_members (org_id, user_id, role, status)` — a **proper** relational membership join, with `designation` as the role's display title. This is the **correct** model, and it is populated (2 rows locally).
3. `org_affiliations (account_type, account_id, user_id, relation, title, current, is_public, listable_from)` — a newer, richer affiliation model with its own privacy controls and a "listable from" date. 0 rows.

**And the free-text field is actively wrong**, not merely untidy: one of the four local rows has `organisation_name = 'Bangalore'` — a city in the organisation-name field — and another has `'Chennai, India'`. The same organisation appears under three capitalisations. **[V]**

**How are locations stored?**
**Inconsistently, in three shapes, and never canonically:** **[V]**

| Location fact | Where | Shape |
| --- | --- | --- |
| A person's location | `users.location` (`VarChar`) | Free text, inconsistent spacing, **no state field, no code** |
| An organisation's location | `organizations.city` + `.pincode` | Two separate free-text columns; **no state** |
| An institution's location | `institutions.city` + `.state` + `.pincode` | The only entity with a state |
| A post's location | `posts.details` JSON | Free text, resolved at match time by `resolvePlace` |
| Any canonical place | **nowhere** | — |

**A pincode exists on two entities and is never used to join to anything.** There is no pincode → district → state table. **[V]**

**Are there existing aliases or normalisation mechanisms?**
**Three, all in the wrong place to be useful:** **[V]**

| Mechanism | Where | What it does | Used by search? |
| --- | --- | --- | --- |
| `STATES` / `CITIES_BY_STATE` / `CITY_COORDS` | `src/alerts/places.ts` | 36 states, 262 city names + aliases, 63 coordinates | **No** |
| `skillCatalog.ts` `aliases[]` | web app | Per-domain skill synonyms | **No** |
| `recognised_institutions.normalised_name` | PostgreSQL | The canonical dedupe key | **No** — the table is empty |

**Search has no alias mechanism at all.** `likePattern()` lower-cases and collapses whitespace — that is normalisation, not aliasing. **[V]**

**Can an institution exist without registered users?**
**Yes — that is the normal case today.** `institutions` has `created_by` (nullable FK) but **no requirement of any user relation**. All 3 local institutions have **zero** `user_education` links (0/4 populated) and zero `institution_members` (only 1 member row exists, on a different institution). **[V]**

**Can an organisation exist without an associated user?**
**Yes.** `organizations.created_by` is **nullable**. `org_members` is not required. One of the 5 local organisations (`Test Orgq`) has no member rows. The scale database's 3 organisations likewise. **[V]**

**How are skills associated with users and posts?**
**Users: `users.skills` is a `varchar[]` — an unnormalised array.** No join table, no taxonomy, no canonical ids, so two people who both mean "Node.js" can spell it differently and cannot be matched. **Posts: not associated at all** — there is no `post_skills` table and `posts.details` does not carry skills. **[V]**

## 4.3 Duplicated, inconsistent and unstructured data

| # | Finding | Evidence | Tag |
| --- | --- | --- | --- |
| 1 | **The same organisation, three spellings** | `CredoPay Technology Services PVT LTD.` / `CREDOPAY TECHNOLOGY SERVICES PVT. LTD.` / `Chennai, India` in `user_employment.organisation_name`; 0/4 linked to `organization_id` | [V] |
| 2 | **A city stored as an organisation name** | `organisation_name = 'Bangalore'` | [V] |
| 3 | **An abbreviation where the full name should be** | `institution_name = 'NIT Trichy'` — will never match "National Institute of Technology Tiruchirappalli" | [V] |
| 4 | **The same city, two spacings** | `Trichy,TamilNadu` and `Trichy , Tamil Nadu` in `users.location` | [V] |
| 5 | **Two competing profile-history models** | `user_employment.organisation_name` vs `org_members` vs `org_affiliations` | [V] |
| 6 | **Education fields are unconstrained free text** | `degree_field` = `Bachelor of Science in Computer Science` / `Bachelor of Science in Computer Science Trichy` / `CSE` | [V] |
| 7 | **Skills are an unnormalised array** | `users.skills varchar[]`, no taxonomy | [V] |
| 8 | **No state on organisations** | `organizations` has `city` + `pincode` but no `state`, while `institutions` has one | [V] |
| 9 | **A free-text field where a code belongs** | `institutions.type` is `VarChar(30)` with no CHECK, while `organizations.org_type` and `status` are both CHECK-constrained | [V] |
| 10 | **A canonical master table that nobody uses** | `recognised_institutions` — correct shape, 0 rows, no search index | [V] |
| 11 | **A skills vocabulary that lives in the frontend** | `skillCatalog.ts` — with domains and aliases — but the API has no skills vocabulary | [V] |
| 12 | **A location vocabulary that lives in the backend, used by two alerts files** | `places.ts` — with aliases and coordinates — but not by search | [V] |
| 13 | **A pincode that joins to nothing** | `organizations.pincode`, `institutions.pincode`, no pincode directory | [V] |
| 14 | **A nullable `title` on posts** | `posts.title` is nullable — a post with no title is unfindable | [V] |
| 15 | **`posts.details` is an unindexed JSON blob** | 15 post types' worth of type-specific fields, none searchable | [V] |

**The pattern across all 15:** *the vocabulary exists, it is just not in the database.* Five of the six duplicates are solved by moving an existing TypeScript list into a table; the rest need a linking migration. **[R]**

---

# 5. Search requirements

Assessed against the **existing** system, per category.

## 5.1 People and profiles

| Aspect | Finding | Tag |
| --- | --- | --- |
| **Searchable fields** | `full_name`, `username`. **`location`, `skills`, `bio`, `first_name`/`last_name` are not searched.** | [V] |
| **Filters (existing)** | `school`, `org`, `city` — free-text `LIKE` on `user_education.institution_name`, `user_employment.organisation_name`, `users.location`. **All three filter columns are unindexed for trigram.** | [V] |
| **Filters (possible, not built)** | Location (canonical), institution, organisation, skill, designation, connection degree, "has posts", "is a recruiter". | [R] |
| **Sorting requirements** | Today: prefix-first then alphabetical. Needed: relevance (default), name, recently active, most connected, newest. **No sort parameter exists.** | [V] |
| **Expected result information** | `id`, `fullName`, `username`, `avatarUrl`, `location`, `personas`. **No headline, no current role, no skills, no institution.** The role pill exists in `ProfilePanel` but is not part of the search hit. | [V] |
| **Permission restrictions** | `visibility='public'`, `account_state='active'`, `allow_alert_matching`, not self, not blocked either way. `custom` visibility ⇒ invisible to everyone in search. | [V] |
| **Reusable APIs / components** | `GET /api/search?kind=people`, `GET /api/search/suggest`, `SearchSuggestions.tsx`, the `/search` People tab, `personaMeta`. | [V] |
| **Missing functionality** | Typo tolerance, aliases, skill/location search, relevance ranking, sort control, institution and organisation filters, headline in the hit, "did you mean". | [V] |

## 5.2 Schools, colleges and universities

| Aspect | Finding | Tag |
| --- | --- | --- |
| **Searchable fields** | `institutions.name` only. `recognised_institutions.name` is **not searched at all.** | [V] |
| **Filters** | **None.** `institutions.type`, `.city`, `.state`, `.verified` all exist and none is filterable. | [V] |
| **Sorting requirements** | Relevance, then name, then establishment year. | [R] |
| **Expected result information** | `id`, `kind`, `name`, `slug`, `logoUrl`, `city`, `verified`. **No state, no type.** | [V] |
| **Permission restrictions** | `status='approved' AND slug IS NOT NULL AND deleted_at IS NULL`. | [V] |
| **Reusable APIs / components** | `GET /api/search?kind=orgs` (unions institutions with organisations); `affiliations.service.ts::searchPages` (the profile picker); `/institution/[slug]` page. | [V] |
| **Missing functionality** | **The entire directory.** 3 institutions, 0 canonical records, 0 links from any profile. No type filter, no city/state filter, no alias table, no "people who studied here", no duplicate detection, no "suggest a missing institution". | [V] |

## 5.3 Organisations and companies

| Aspect | Finding | Tag |
| --- | --- | --- |
| **Searchable fields** | `legal_name` only. Not `tagline`, `about`, `mission`, `offerings`, `industry`, `domain`, `website`. | [V] |
| **Filters** | **None.** `org_type` (8 values, CHECK-constrained), `verified`, `industry`, `city` all exist and none is filterable. | [V] |
| **Sorting requirements** | Relevance, name, member count (`account_stats.followers` / `members`), recency. | [R] |
| **Expected result information** | `id`, `kind`, `name`, `slug`, `logoUrl`, `city`, `verified`. **No type, no member count.** | [V] |
| **Permission restrictions** | `status='approved' AND slug IS NOT NULL AND deleted_at IS NULL`. **No membership restriction.** | [V] |
| **Reusable APIs / components** | `GET /api/search?kind=orgs`; `app/org/profile-setup/page.tsx` already renders org facts as chips; `pageHref(org)` in `lib/api/pages`. | [V] |
| **Missing functionality** | Trading names / aliases, type filter, state filter (the column does not even exist), verified filter, member count, industry filter, "search employees of this organisation". | [V] |

## 5.4 Countries, states, districts, cities and localities

| Aspect | Finding | Tag |
| --- | --- | --- |
| **Searchable fields** | **Nothing.** No location entity exists. | [V] |
| **Filters** | The People tab's `city` filter is a free-text `LIKE` on `users.location`. | [V] |
| **Sorting requirements** | Relevance, then name, then population (if acquired), then hierarchy. | [R] |
| **Expected result information** | The location itself: name, type, parent chain, coordinates, population. **None of it exists.** | [V] |
| **Permission restrictions** | Public reference data — no restriction. | [R] |
| **Reusable APIs / components** | **`src/alerts/places.ts` — the whole vocabulary already exists**, plus `resolvePlace`, `coordsFor`, `distanceKm`, `citiesWithin`. The alert builder's `near:` condition already implements radius matching over the hard-coded list. | [V] |
| **Missing functionality** | District and locality tiers, a canonical table, coordinates in the database, a hierarchy, a `2dsphere`/GiST index, aliases searchable, vernacular names, postal-code linkage, and **the whole thing surfaced through an API**. | [V] |

**This is the highest-value gap per unit of effort in the entire assessment.** The vocabulary exists, with aliases and coordinates; only its storage and its exposure are missing. **[R]**

## 5.5 Posts and community content

| Aspect | Finding | Tag |
| --- | --- | --- |
| **Searchable fields** | `title` only. **Not `body`, not `details`.** | [V] |
| **Filters** | **None.** `post_type` (15 values, indexed), `published_at`, `account_type`/`account_id`, `author_id` all exist and none is filterable. | [V] |
| **Sorting requirements** | Recency (today's only option). Needed: relevance, recency, most-liked, most-commented, date range. | [V] |
| **Expected result information** | `id`, `postType`, `title`, `excerpt` (`left(body,240)`), `publishedAt`, `author {displayName, avatarUrl}`. | [V] |
| **Permission restrictions** | `status='published' AND deleted_at IS NULL`, plus bidirectional block exclusion on the author. The author's own `visibility` is not consulted. | [V] |
| **Reusable APIs / components** | `GET /api/search?kind=posts`; `postTypeLabel(code)`; the `/search` Posts tab; the feed's keyset pagination. | [V] |
| **Missing functionality** | Body search, relevance ranking, category filter, date filter, author/organisation filter, skills, a canonical post location, "more from this author". | [V] |

## 5.6 Skills and categories

| Aspect | Finding | Tag |
| --- | --- | --- |
| **Searchable fields** | **Nothing.** `users.skills` is not searched; `post_type` is not a filter. | [V] |
| **Filters** | None. | [V] |
| **Sorting requirements** | Relevance, then popularity (count of people with the skill). | [R] |
| **Expected result information** | The skill (name, domain, aliases, count), and optionally the people/post types that use it. | [R] |
| **Permission restrictions** | The skill itself is public; the **people** behind it inherit their visibility rules. | [R] |
| **Reusable APIs / components** | **`skillCatalog.ts`** (domains, aliases, skills) and **`postTypeLabel`** (the 15 categories). | [V] |
| **Missing functionality** | A `skills` table, a `user_skills` join, a `categories` table, skill synonyms in the search engine, a skill facet on people, a skill facet on posts. | [V] |

## 5.7 Jobs and opportunities (brief says "future")

| Aspect | Finding | Tag |
| --- | --- | --- |
| **Reality check** | **Five of the fifteen post types are already jobs or opportunities**: `job_opening`, `internship_opening`, `freelance_gig`, `funding_opportunity`, `mentor_opportunity`. The data exists and is categorised today. | [V] |
| **Searchable fields** | `posts.title` only. The structured detail — role, company, stipend, location, skills, deadline — lives in `posts.details` (JSON) and is **not searched**. | [V] |
| **Filters** | None. `post_type` and `details` are both filterable in principle. | [V] |
| **Sorting requirements** | Relevance, then deadline, then recency. | [R] |
| **Expected result information** | Title, type, organisation, location, salary/stipend range, skills, deadline, author. **Almost none of it is in the search hit today.** | [V] |
| **Permission restrictions** | Same as posts. | [V] |
| **Reusable APIs / components** | `postTypeLabel`; the create-post schema per type; `posts.details` already carries the structured fields. | [V] |
| **Missing functionality** | **If "jobs" means a first-class vertical with its own entity, it does not exist and would need its own table** — `post_type` is a reasonable substitute for v1. If it means "make the five existing types searchable", it is a filter plus a details-indexing job. **This is a scope decision: §11 Q19.** | [V] / [R] |

---

# 6. MongoDB search feasibility, and the six options

## 6.1 What MongoDB Community Edition can actually do today

**The landscape changed on 30 June 2026.** MongoDB Search and Vector Search reached **general availability** for self-managed **Community Edition and Enterprise Advanced**. **[V]**

| Capability | Status in Community Edition | Detail |
| --- | --- | --- |
| **Native full-text search** | **Yes, from MongoDB 8.2+** | `$search`, `$searchMeta` aggregation stages, plus `$vectorSearch`, `$rankFusion`, `$scoreFusion`. Built on **Apache Lucene**, the same engine as Elasticsearch/OpenSearch. |
| **Autocomplete** | **Yes** | Via `$search` with the `autocomplete` operator. |
| **Fuzzy matching / typo tolerance** | **Yes** | Via `$search` with the `fuzzy` operator. |
| **Faceting** | **Yes** | Via `$searchMeta`. |
| **Highlighting** | **Yes** | Via `$search`. |
| **Synonyms** | **Yes** | Via `$search` synonym mappings. |
| **Hybrid / semantic search** | **Yes** | `$rankFusion` / `$scoreFusion`; `$scoreFusion` went GA in 8.3. |
| **Vector search** | **Yes** | `$vectorSearch`, with an optional automatic embedding feature. |
| **Change streams** | **Yes** (replica set required) | The standard mechanism for keeping a derived index in sync — directly relevant to §9. |
| **Geospatial** | **Yes**, since 2.4 | `2dsphere` / `2dsphere`+`2d` indexes; `$geoWithin`, `$geoIntersects`, `$near`. Available in **every** edition. |
| **Aggregation pipelines** | **Yes** | Full `$match`/`$facet`/`$lookup`/`$unwind`/`$bucket`/`$sortByCount`. |
| **Regex search** | **Yes** | Works, but **a leading wildcard (`%term%`) cannot use a B-tree index** — MongoDB has **no trigram index**. Anchored prefixes (`^term`) *can* use an index. |
| **Legacy `$text` (text indexes)** | **Yes, on every version** | See the limitations below. |

**The two conditions that decide it for I2HUB:** **[V]**

1. **It requires MongoDB 8.2+. You run 7.0.43.** (MongoDB 9.0 is the current release, GA 29 Sept 2026; 8.2 reached EOL on 31 July 2026; 7.0 is still supported and was patched in the 2026 security rounds.) Moving to 9.0 is a **major-version upgrade of the database that currently holds your notifications**, with a documented migration path.
2. **`mongot` is a separate binary that runs alongside `mongod`.** "No external search engine" is true in the sense that there is no separate *product* to license and no index to sync — but there **is** a second process to deploy, configure, monitor, patch and keep in step with the database. Community Edition packaging is **tarball or container only** (no apt/yum) and **Linux only** (no macOS/Windows). `mongot` has its own `/health` endpoint (200 SERVING / 503 NOT_SERVING) suitable for container probes.

## 6.2 The legacy `$text` path — what it gives and what it does not

If MongoDB stays at 7.0, the only in-database search is `$text` with a text index. Its documented limits: **[V]**

| Capability | `$text` on MongoDB 7.0 |
| --- | --- |
| Stemming / tokenisation | Yes, but **English by default**, ~15 languages, and `default_language: 'none'` disables it. **No auto-detection.** |
| Case / diacritic insensitivity | Yes (text index v3, the default). |
| Typo tolerance | **No.** "mongdb" matches nothing. |
| Autocomplete / prefix | **No.** "postgr" does not match "postgres". An **anchored regex** (`^postgr`) can use a plain index. |
| Synonyms | **No.** |
| Facets / highlighting | **No.** |
| Ranking | Field weights + a `textScore`. **No proximity, no fuzziness, no boosting.** |
| Text indexes per collection | **Exactly one.** All searchable fields must go into it. |
| Sorting | **Cannot use a text index for sort order** — the sort runs in memory. |
| Query shape | One `$text` per query; **cannot appear inside `$or`/`$elemMatch`**; **cannot be combined with `$near`**. |
| Write cost | Every unique stemmed word becomes an index entry. |

**Verdict on `$text` for I2HUB: it does not meet the requirements.** It cannot do typo tolerance, aliases, autocomplete or faceting — and aliases are not optional for I2HUB, because "Trichy" ≠ "Tiruchirappalli" is the central requirement. It is, however, adequate for a simple "find documents containing these words" over modest data. **[R]**

## 6.3 Options A–F

| | **A. PostgreSQL FTS + pg_trgm + PostGIS** | **B. MongoDB CE search** | **C. MongoDB + Meilisearch** | **D. PostgreSQL + Meilisearch + PostGIS** | **E. OpenSearch** | **F. Typesense** |
| --- | --- | --- | --- | --- | --- | --- |
| **Licence** | PostgreSQL Licence (MIT-like) + PostGIS LGPL-2.1 | **SSPL v1** (source-available, **not OSI-approved**) | SSPL v1 (Mongo) + MIT (Meilisearch) | PostgreSQL + MIT + LGPL-2.1 | **Apache-2.0** | **GPL-3.0** (server), Apache-2.0 client |
| **Commercial use** | Yes, unrestricted | Yes — SSPL §13 copyleft bites only if you offer MongoDB *as a service to third parties* | As B + C | Yes, unrestricted | Yes | Yes, but the **server is GPL-3** |
| **Self-hosting** | Already running | Yes — needs **MongoDB 8.2+** and a `mongot` sidecar | Yes | Yes | Yes | Yes |
| **Typo tolerance** | `pg_trgm.similarity` only (fuzzy, but not a real search-grade implementation) | **Yes** (Lucene `fuzzy`) | **Yes** | **Yes** | **Yes** (`fuzziness: AUTO`) | **Yes** (per query, per field) |
| **Autocomplete** | Manual | **Yes** | **Yes** | **Yes** | Via edge-ngrams + config | **Yes** (built-in) |
| **Synonyms / aliases** | Manual (`ts_synonym` tables) | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** |
| **Facets** | Manual (`GROUP BY`) | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** |
| **Ranking** | Weak (`ts_rank`) | Lucene | Meilisearch rule list | Meilisearch rule list | BM25 + DSL | Text-match + `sort_by` |
| **Geospatial** | **PostGIS** (native, GiST) | `2dsphere` (native) | Meilisearch `_geo` | **PostGIS + Meilisearch `_geo`** | Native | Native |
| **Multilingual / Indic** | `simple`/`english` only, no auto-detection | **40+ Lucene analysers** | **Charabia, 100+ languages, auto-detection** | **Charabia** | Full Lucene | Per-field `locale`, no auto-detection |
| **Scaling model** | Single Postgres; read replicas; partition at the limit | mongod + mongot; sharded by `user_id` | Meilisearch (memory-mapped) | Same | Mature distributed sharding | **RAM-only, no sharding** |
| **Operational complexity** | **Lowest** — nothing new to run | **Medium-high** — a major DB upgrade + a second process + new monitoring | **Medium-high** — two systems, two sync paths | **Medium** — one new stateless binary | **High** — JVM, shards, replicas, tuning | **Low-medium** — one binary, but RAM-bound |
| **Sync burden** | None | Built in (change streams → mongot) | **Two** paths (Postgres→Meili, Mongo→Meili) | One path | One path | One path |
| **Fits I2HUB's data?** | Yes — all the data is already here | **No** — Mongo has only notifications | Poorly — Mongo has only notifications | **Yes** — all the data is already here | Yes | Yes, until RAM binds |
| **Verdict** | **Viable alone to ~100k users.** No typo tolerance, no synonyms, no field weighting, no autocomplete. | **Not viable without a MongoDB major upgrade**, and the data isn't there. | **Two sync paths for one dataset.** | **Recommended** | Right ceiling, wrong today | **Wrong on licence + RAM** |

**Notes on the licences, since the brief asked me to verify rather than assume:** **[V]**

- **MongoDB Community Edition is under SSPL v1** (all versions since 16 Oct 2018). MongoDB's own words: *"source-available and free-to-use"* — **not OSI-approved open source**. Section 13's copyleft applies only if you offer MongoDB's functionality as a service to third parties. It does **not** apply to internal-only use or to applications built on top of it.
- **Meilisearch Community Edition is MIT.** The **Enterprise Edition** components (sharding, dynamic search rules, and the HA features) are **BUSL-1.1**.
- **Typesense's server is GPL-3**; the official clients are Apache-2.0. If I2HUB only ever calls the HTTP API, the GPL obligation attaches to the server process, not to I2HUB's code — but it does constrain how the server is distributed.
- **OpenSearch is Apache-2.0** and has been under the Linux Foundation since September 2024.
- **Elasticsearch 9.5.6 is triple-licensed AGPLv3 / SSPL / ELv2.** ELv2 forbids offering it as a hosted service.

## 6.4 The RAM evidence, since it decides B vs D

A third-party benchmark run on **10 November 2026** against the same 304-document corpus: **Meilisearch v1.56.2 stayed between 140 and 162 MiB; Typesense 30.2 sat at ~285 MiB idle**, because Typesense holds the whole index in RAM. **[V]** (third-party measurement, not I2HUB's own — but the architectural difference is structural, not incidental.)

## 6.5 Why not the popular answers

- **Not Typesense.** GPL-3 on the server, RAM-only, no sharding, no auto language detection — against a project whose stated goal is permissive, independently self-hostable, open-source operation on a small-RAM box. **Its container sitting in `docker-compose.yml` is a stale declaration, not an argument.**
- **Not OpenSearch today.** Apache-2.0 makes it the *right ceiling*, but a JVM heap wants 8 GB on a 16 GB box, and I2HUB's entire current infrastructure is one VM with Caddy and six containers. That is a large-complexity premium for headroom that is not needed yet — and the Meilisearch → OpenSearch path stays open through a thin `SearchEngine` interface.
- **Not MongoDB-native search today.** Not because it is bad — it is genuinely good — but because it needs a **major MongoDB upgrade on the database that holds your notifications**, plus a `mongot` sidecar, plus the **SSPL** question answered, to index a dataset MongoDB does not hold. If I2HUB later moves a large part of its content into MongoDB, **this option gets better, and it is worth revisiting.**
- **Not Elasticsearch.** AGPLv3/SSPL/ELv2 is a poor fit for a platform intended to stay independently self-hostable.

## 6.6 Recommendation

**Option D — PostgreSQL + Meilisearch + PostGIS.** **[R]**

| Layer | Technology | Licence | Job |
| --- | --- | --- | --- |
| Canonical data | **PostgreSQL 16 + PostGIS** | PostgreSQL + LGPL-2.1 | Institutions, locations, skills, organisations, education/employment links. Authoritative filtering (visibility, blocks, membership). Radius and containment queries. |
| Lexical index | **Meilisearch** | **MIT** | Typo tolerance, prefix/typeahead, synonyms and aliases, field-weighted ranking, faceting, sorting, geo radius, multi-index grouped search. |
| Precise lookup | **pg_trgm** (existing) | PostgreSQL | Exact-substring fallback, the `school`/`org`/`city` filters, fuzzy candidate generation for "did you mean". |

**Why D over A:** A cannot do typo tolerance, synonyms, field weighting or autocomplete, and those are product requirements, not performance problems. **[R]**

**Why D over B/C:** the data is in PostgreSQL. Putting a search index on the database that holds notifications means building a second synchronisation path for no benefit. **[R]**

**Why D over E:** operational cost and JVM heap are disproportionate to the current scale; the migration path stays open. **[R]**

**Why D over F:** GPL-3 server copyleft plus RAM-only storage. **[R]**

**Two conditions on the recommendation:** **[R]**

1. **The engine is a candidate generator; PostgreSQL is the authorisation layer.** Every result is re-checked against Postgres before it is returned. This keeps the blast radius of an indexing bug at "a stale name" rather than "a private profile".
2. **Meilisearch CE has no sharding.** At 10M users, the licence decision must be revisited (Meilisearch EE under BUSL-1.1, or a planned move to OpenSearch). **This is §11 Q6.**

---

# 7. Existing infrastructure and scaling

## 7.1 Deployment architecture, containers, networking, storage

Covered in §1.8. In brief: **six containers on one Compose network (`i2hub-net`), five named volumes plus a `/srv/media` bind mount, Caddy publishing 80/443, no resource limits, one deploy pipeline that is `workflow_dispatch`-only and gated on the phrase `deploy`, and no production environment.** **[V]**

**Internal networking:** all services reach each other by Compose service name over `i2hub-net`. The browser reaches the API through Caddy on a separate hostname. **No service-to-service authentication beyond the shared Docker network** — which means **a new service on that network is reachable by anything else on it.** A search engine added there must not be reachable from the internet and must carry its own API key. **[R]**

**Persistent storage:** `postgres_data`, `redis_data`, `mongo_data`, `caddy_data`, `caddy_config` are Docker named volumes on the VM's disk; `/srv/media` is a bind mount on a dedicated disk attached via `fstab`. **[V]**

## 7.2 Backup and recovery

**There is no backup mechanism in the repository.** **[V]**

| Expected | Found |
| --- | --- |
| `pg_dump` script | **None** |
| `mongodump` script | **None** |
| Scheduled backup job | **None** |
| Volume snapshot / offsite copy | **None in the repo** (the VM's own disk arrangement is unknown — **[U]**) |
| Restore runbook | **None** (`docs/runbooks/deployment-rollback.md` covers *code* rollback, not data) |
| Retention | Mongo only, via the TTL index |

The one relevant sentence in the repository is in `docs/engineering-baseline.md`: **"do not treat staging as a media backup."** **[V]**

**This is a prerequisite for a search index, not a side quest.** The recommended architecture makes the engine a **rebuildable derived read model** — its backup strategy is "back up PostgreSQL, rebuild the index from it". **That only works if PostgreSQL is actually backed up.** **[R]**

## 7.3 Monitoring and logging

| Expected | Found |
| --- | --- |
| Prometheus / metrics endpoint | **None** |
| Grafana / dashboards | **None** |
| OpenTelemetry / tracing | **None** |
| Sentry / error reporting | **None** |
| Loki / log shipping | **None** |
| Log rotation | **None in the repo** (Docker's default json-file driver applies) |
| Structured request logging | **None.** NestJS `Logger` to stdout only. |
| Health checks | **Yes** — per-container `healthcheck` in the compose, plus `GET /health` on the API (`wget --spider`), and `/health` on `mongot` if it is ever added. |
| NestJS Observe | **Wired in, disabled.** `createObserveModule()` is imported, but `observeEnabled` is `Boolean(<both OBSERVE keys present>)` and **neither key is set in `.env`, `.env.example` or `.env.development`.** When disabled the module is not imported and the instrument option is not passed. |

**Every observability answer in §10 is therefore [U].** The single most valuable instrumentation decision is **enabling Observe** — the plumbing is already written, and it would give request-level latency, error rates and route coverage across the whole API **with one env var pair**, not a bespoke pipeline. **[R]**

## 7.4 Existing Redis and queue infrastructure — and how a new service would be deployed

Redis: one container, `redis:7-alpine`, `redis_data` volume, no `maxmemory` policy configured in the compose, used for sessions, rate limits, the socket adapter and notification counters. **[V]**

Queues: three PostgreSQL tables polled by in-process workers, `SKIP LOCKED`, with retry, `next_attempt_at` backoff, unique keys for replay safety, and a per-post ceiling. **[V]**

**Adding a search engine as an independent service:** **[R]**

1. Add a block to `infra/server/old-gcp-vm/docker-compose.staging.yml`: image from GHCR, its own named volume, `restart: unless-stopped`, a `healthcheck`, `networks: [i2hub-net]`, **no `ports:` mapping**, and a master API key from the VM `.env`.
2. Add a third build step to `deploy.yml` (API and web already build this way) and push to GHCR tagged with the commit SHA.
3. The API reaches it at `http://<service>:8108` over `i2hub-net`.
4. The staging compose copy is applied by the existing deploy job; a rollback is a deploy of an older commit.

**This works today, with no new infrastructure and no new deployment mechanism.** **[V]**

## 7.5 Scale evaluation

**Distinguishing the four numbers the brief asks about — this is where the honest answer lives.**

| Measure | Value | Status |
| --- | --- | --- |
| **Registered users** | **16** local · **19** staging · **289,140** in the *synthetic* `iihub_scale` | **No production database exists.** The 289,140 figure is seeded synthetic data, **not real users**. |
| **Monthly active users** | **2,000,000** | **An assumption**, stated in `docs/adr/0001-notification-store.md` for the 10M-user target ("Assume 2M daily active users"). **Not measured.** Note it says *daily*, and it is a planning assumption, explicitly "not measured". **[U]** |
| **Concurrent users** | **unknown** | The socket.io adapter is present, but no connection counter is exported and there is no metric. **[U]** |
| **Search requests per second** | **unknown** | **There is no request logging, no APM and no analytics pipeline.** The 120/min per-person rate limit *bounds* a single person's rate but says nothing about aggregate traffic. **[U]** |
| **Posts** | **36** local · **1,000,007** scale (synthetic) | |
| **Total database size** | `iihub_local` **12 MB** · `iihub_scale` **4,368 MB** (Postgres) + **~304 MB** (Mongo) | |

**What is genuinely known about scale:** the *shape* of the data at 1M rows (289,140 users / 1,000,007 posts / 4M likes / 800k comments / 1.15M alert rules / 1.16M connections / 2.05M audit rows) and the **measured latencies** in §0.2. **[V]**

**What is not known:** every traffic figure. **A search engine cannot be sized without traffic, and I2HUB has no search telemetry whatsoever.** This is the first thing to fix. **[R]**

### The four scenarios

These are **conditional statements about what breaks when**, not projections. **[R]**

| Scenario | Data shape | Search needs | Infrastructure | The binding constraint |
| --- | --- | --- | --- | --- |
| **10,000 users** | 10k users, ~50k posts, ~2k institutions, ~10k education records | Typo tolerance, aliases, a unified typeahead | **Nothing new.** Postgres + the existing topology | None. **Do not add an engine yet.** |
| **100,000 users** | 100k users, ~500k posts, ~50k institutions | The above, plus faceting, date filters, relevance | **+ Meilisearch** (1 container, ~1–2 GB RAM, ~2 GB disk) | The two missing trigram indexes, and the master directories |
| **1,000,000 users** | 1M users, ~5M posts, ~1.5M institutions, ~1.5M education records | Full: body search, filters, geo, multi-index grouping, ranking | **+ Meilisearch** (~2–4 GB RAM, ~10–20 GB disk) + **the indexer as its own container** + Postgres read replica if reporting warrants | **Write amplification on every post publish** (two search indexes on `posts`); indexer CPU competing with request serving if it stays in-process |
| **10,000,000 users** | 10M users, ~50M posts, ~1.5M institutions, ~15M education records | The same, at scale, plus sharding and HA | Meilisearch CE **cannot shard** → the licence decision is reopened; multi-node Postgres; a dedicated ingest tier | **Memory and the CE/EE licence boundary.** Also: `user_education`/`user_employment` `EXISTS` filters become the dominant people-search cost and must be replaced by FK-backed joins |

**Two structural notes that hold at every scale:** **[R]**

- **MongoDB does not scale differently here — it holds one collection.** At 10M users the notification store is the Mongo problem, and it is *already solved* by the ADR (TTL index, shard by `user_id`, unread count in Redis, keyset cursors, no totals). **Search is a different problem with a different answer.**
- **The RAM constraint is real.** The development machine has ~7.7 GB total with ~0.6–1.9 GB free, and the jest heap is capped at 1 GB. **A RAM-only engine is unshippable at that size; a memory-mapped one degrades in latency instead of failing to start.** This is the single strongest technical argument for Meilisearch over Typesense for *this* project.

---

# 8. Security and privacy

## 8.1 The governing rule

**The search index must never be able to return something the API would not return.** Concretely: the engine is a **candidate generator**; PostgreSQL is the **authorisation layer**; every rule is re-checked against Postgres on every response. **[R]**

This is achievable because the current rules are a short, explicit list — and it is the reason the migration is low-risk. The danger is that an engine's filter syntax makes it *tempting* to push authorisation into the index, which is exactly how a search index becomes an authorisation bypass. **[R]**

## 8.2 Per-entity review

| Surface | Rule today | Index policy | Tag |
| --- | --- | --- | --- |
| **Public vs. private profiles** | `visibility='public'` only. `private` and `custom` are excluded entirely. | Index only `visibility='public'` individuals; **re-check on every result**; never index `visibility_people` (it is itself sensitive). | [V]/[R] |
| **Blocked users** | Bidirectional exclusion inside the search SQL, on both people and post authors. | **Do not index block state as a filter.** Re-check against Postgres per candidate. | [V]/[R] |
| **Connection restrictions** | `user_connections.status` ∈ accepted/pending/declined/blocked/withdrawn. The unique key is on `LEAST/GREATEST(requester, addressee)` — **one row per pair whichever side asked first.** | Never indexed as a search filter; used only for ranking boosts (connection degree) and for exclusion. | [V]/[R] |
| **Organisation visibility** | `status='approved' AND slug IS NOT NULL`. **No membership restriction.** `org_affiliations.is_public` + `listable_from` govern *affiliation* visibility, not org visibility. | Index approved orgs with a page only. **Do not index private orgs.** | [V]/[R] |
| **Post visibility** | `status='published' AND deleted_at IS NULL` + author block exclusion. **The author's own `visibility` is not consulted** — a private person's published post is findable. | Index published, non-deleted posts only; **re-check the author block on every result**. | [V]/[R] |
| **Account deletion** | `account-deletion.service.ts` deletes posts, likes, reshares, comments, connections, follows, alerts and preferences, and explicitly `del`s `notif:{userId}:count` and `notif:{userId}:latest`. | **The erasure path must also remove every search document.** It currently knows nothing about a search index. See §8.4. | [V]/[R] |
| **Data retention** | Notifications: Mongo TTL 60 days. Alert rules: `deleted_at` + a partial index. Sessions: idle 1 h / absolute 30 days. Devices: `device-retention` sweeper. | The search index must have its own retention rule for anything transient, and must honour `deleted_at` on every entity it indexes. | [V]/[R] |
| **Sensitive fields** | **Never index:** `users.email`, `users.phone`, `users.oauth_sub`, `users.date_of_birth`, `visibility_people`, `user_education.verified_email_hash`, `user_employment.verified_email_hash`, `user_resumes.content` (a bytea), `user_devices.masked_ip`, `audit_log` (any field), `organizations.contact_email`/`contact_phone`, `institutions.contact_email`/`contact_phone`, `platform_admins`. | Whitelist what goes into a document. **Never a denylist** — the denylist will drift. | [R] |
| **Administrative access** | `platform_admins` + `RbacGuard` govern admin surfaces. | Admin tooling (reindex, reconcile, suggestion review) is a **separate authenticated surface**, never exposed through the public search API. | [V]/[R] |

## 8.3 The one leak worth designing out now

**Blocked-user counts.** If the engine returns a **total** hit count computed over its own index, and blocked people are not removed from that index, then the count leaks the existence of blocked people. **[R]**

Two mitigations: **[R]**

1. **Never expose an engine-computed total for the people kind.** Return `hasMore` instead. (Note that the current API already follows this pattern for notifications — the ADR says *"no OFFSET, no total"*.)
2. If a total is genuinely needed, compute it in PostgreSQL.

## 8.4 How stale or deleted records leave the index

**This is the highest-risk area, because the erasure path does not know a search index exists.** **[V]**

| Event | Today | Required for search |
| --- | --- | --- |
| **User erased** | Rows deleted across ~10 tables; Redis keys `del`'d. **Nothing to do with an index.** | Delete every document for that user — profile, posts, comments, education, employment — and **verify the deletion.** |
| **Post deleted** | `posts.deleted_at` set (soft). | Remove from the index. A soft delete must not leave a live hit. |
| **Person blocks someone** | `user_connections.status='blocked'`. | **Nothing** — the index is not filtered by block state; the API re-checks. **This is why block state must not be indexed.** |
| **Profile visibility changes** | `users.visibility` updated. | **Nothing in the index** if only public profiles are indexed and the API re-checks — **except** that a public→private change must remove the document if the index is public-only. **Decision needed: §11 Q12.** |
| **Organisation unapproved** | `organizations.status` changes. | Remove from the index. |
| **Institution merged / renamed** | No mechanism exists today. | The alias table and the index both need the mapping. |

**The safe pattern, and the one I recommend:** **[R]**

- **A single `account-erased` job**, expanded by the indexer into every affected document type. **One code path, one place to test, no chance of a missed document type.** (Today `account-deletion.service.ts` enumerates tables itself — the indexer must not need a parallel edit every time a new entity is indexed.)
- **A nightly reconciliation** comparing the PostgreSQL row count per entity against the engine's document count, plus a sampled content hash. A count mismatch is cheap and catches every gross failure; the hash catches silent staleness.
- **A rebuild that is safe to run at any time** — because the index is derived, a full rebuild is the disaster-recovery procedure for the index itself.

---

# 9. Search data synchronisation

## 9.1 The mechanism that already exists

I2HUB has **no event bus, no CDC and no broker** — but it has something better-suited, already proven at scale: **[V]**

```
  write → commit (same transaction) → a queue row → a poller claims it with
  SKIP LOCKED → idempotent work → a status update
```

**Proof points from the engineering baseline:** **[V]**

- Org fan-out: **5,000 rows in 7.7 s (~646/s)**, chunked at 2,000 per claim, cursor persisted.
- **Re-running the fan-out wrote no duplicate rows** — the row count stayed at 5,000 and the job stayed `done`, because a unique `event_id` makes a replay a no-op.
- Alert matching: **5,000 matches in 128.2 s (~39/s)**, bounded by `ALERT_MATCH_MAX_PER_POST`.
- Email outbox claim: **16.8 ms**. Alert-job claim: **5.2 ms**.

## 9.2 The options, assessed against this codebase

| Option | Fit | Verdict |
| --- | --- | --- |
| **Transactional outbox** (a queue row written in the same transaction as the source change) | **Exact match for the existing pattern.** `org_fanout_jobs` and `email_outbox` already are outboxes. | **Recommended.** No new infrastructure, no new dependency, proven at 646/s with replay safety. |
| **Change streams** (MongoDB) | Available in Community Edition, but **requires a replica set**, and MongoDB holds only notifications. | **Not applicable to the main dataset.** Would be the mechanism *if* search ever indexed Mongo content. |
| **Postgres logical replication / CDC (Debezium)** | Would need a Kafka topic and a connector — a new broker, a new dependency, a new failure mode. | **Disproportionate.** The outbox already does this job. |
| **A dedicated queue service (BullMQ / RabbitMQ)** | Would give real concurrency isolation, at the cost of a new service and a new failure mode. | **Revisit at 1M+ users**, when the indexer must not compete with request serving. |
| **Write-through (index inline in the request)** | Puts the engine's availability on the critical path of every post publish. | **Rejected.** A search outage becomes a product outage. |
| **Full nightly rebuild** | Simple and always correct — but a 5M-post rebuild every night is not viable, and it makes the index stale for up to a day. | **Rejected as the primary mechanism; kept as the disaster-recovery procedure.** |

## 9.3 The recommended design

```
  API writes → PostgreSQL commits the row AND a search_index_jobs row
                (same transaction — one commits or neither does)

  Indexer worker (in-process setInterval, exactly like mail-worker and
  org-fanout-worker; its own container at 1M+ users):
      UPDATE ... SET claimed_at = now()
       WHERE id IN (SELECT id FROM search_index_jobs
                     WHERE status='pending' AND next_attempt_at <= now()
                     ORDER BY next_attempt_at
                     FOR UPDATE SKIP LOCKED LIMIT n)
      → upsert or delete the document in Meilisearch
      → mark done, or retry_count++ / next_attempt_at backoff, or dead-letter
```

**Every requirement in the brief, and how it is met:** **[R]**

| Requirement | Mechanism |
| --- | --- |
| **Transactional outbox** | The job row is written in the same transaction as the source change. |
| **Change streams** | Not needed — the outbox is strictly stronger for this use (durable, transactional, replayable). |
| **Background workers** | A fourth instance of the existing worker pattern. |
| **Event queues** | The existing database-table queue. |
| **Retry** | `retry_count` + `next_attempt_at` with backoff — exactly what `email_outbox` does. |
| **Dead-letter handling** | After N failures the job is marked `failed` with the error and surfaces on an admin dashboard. **Never silently dropped.** |
| **Duplicate event prevention** | A unique `(entity_type, entity_id, version)` on the job row — the same trick as `org_fanout_jobs`' unique `event_id` and `alert_matches`' unique `(rule_id, post_id)`. |
| **Out-of-order update protection** | **Use the version column that already exists.** `posts.version` is an `Int` bumped by a DB trigger on every update. The worker skips a job whose version is older than the document's current version. **This makes out-of-order delivery harmless** — the most common cause of a permanently stale index. Add the same counter to `users`, `organizations`, `institutions`. |
| **Full index rebuilds** | A batched, resumable script that streams from PostgreSQL into a **new** index, then swaps. The live index is never empty. **A rebuild is also the backup-restoration procedure for the index.** |
| **Data reconciliation** | A nightly job comparing PostgreSQL row counts against engine document counts per entity, plus a sampled content hash. |

**One extra safety property worth building in:** the worker's job row should carry the **entity's version**, and the engine's document should carry it too. A job for version 7 arriving after version 8 is indexed is discarded, not applied. **[R]**

---

# 10. Search performance and observability

## 10.1 What is recorded today

| Signal | Recorded? | Detail |
| --- | --- | --- |
| **Search request volume** | **No** | No request logging, no counter, no metric. **[V]** |
| **Search latency** | **No** | No histogram, no timer, no APM. The only latency data is the `EXPLAIN (ANALYZE)` work in `docs/engineering-baseline.md`, which is a **developer-time diagnostic against synthetic data**, not production telemetry. **[V]** |
| **Zero-result queries** | **No** | **[V]** |
| **Popular queries** | **No** | **[V]** |
| **Click-through rate** | **No** | No search-result click tracking exists. **[V]** |
| **Indexing delays** | **No** | There is no index. **[V]** |
| **Cache hit rates** | **No** | There is no search cache, and no cache instrumentation for the Redis uses that do exist. **[V]** |
| **Database query performance** | **Partially — offline only** | `docs/engineering-baseline.md` §8 and §8.6 record `EXPLAIN (ANALYZE, BUFFERS)` timings against `iihub_scale`. **This is the single most valuable performance asset the project has**, and it is not automated. **[V]** |

**The one thing that is close to telemetry:** `account_daily_stats` — 1,354,009 rows in the scale database — records per-account per-day activity. It is **not** connected to search, but it is the natural home for a "searches per day" counter. **[V]**

## 10.2 The gap, stated plainly

**Every single metric in §10 is currently unavailable.** **[V]**

This has three consequences that matter more than the missing dashboards: **[R]**

1. **The engine cannot be sized.** There is no QPS figure.
2. **The relevance work cannot be judged.** Without a judged query set and a zero-result rate, "is this better?" is unanswerable.
3. **The indexer cannot be tuned.** Without an indexing-lag figure, a slow indexer is invisible until users complain.

## 10.3 What to measure, and how

### Phase A — before any engine (the enabling step)

**Recommendation, in order:** **[R]**

1. **Enable NestJS Observe.** The plumbing is already written (`createObserveModule()` in `app.module.ts`, gated on `OBSERVE_APP_KEY` + `OBSERVE_APP_SECRET`). Setting two environment variables turns on request-level latency, error rates and route coverage **across the entire API** — including search — with no bespoke pipeline. **This is the cheapest, highest-leverage instrumentation available and it is one env var pair away.** Note the comment in the code explaining why it is off: the old scaffold shipped placeholder keys, spawned the telemetry agent everywhere, and the collector rejected every batch with 401. Fix the keys properly, not with placeholders.
2. **Add a search-specific counter in-process** if Observe does not cover the dimensions needed: per-kind request count, result count, and a zero-result flag.
3. **Measure the people `school`/`org` filters** with `EXPLAIN (ANALYZE, BUFFERS)` on `iihub_scale` — the known-unmeasured path with a known structural defect. Cheap, and it sizes Phase 6 of any plan.

### Phase B — the analytics table

**Recommendation: one PostgreSQL table, written in-process, no external analytics service.** **[R]**

```sql
CREATE TABLE search_queries (
  id            bigserial PRIMARY KEY,
  occurred_at   timestamptz NOT NULL DEFAULT now(),
  session_hash  bytea,          -- HMAC of the session id, not the id itself
  kind          varchar(20) NOT NULL,
  query_hash    bytea,          -- HMAC of the normalised query
  query_text    varchar(200),   -- NULL unless opted in AND k-anonymity met
  result_count  int NOT NULL,
  latency_ms    int NOT NULL,
  took_ms       int NOT NULL,   -- engine time
  was_zero      boolean NOT NULL,
  clicked_kind  varchar(20),
  clicked_id    uuid,
  click_rank    int
);
```

| Rule | Why |
| --- | --- |
| **No third-party analytics.** No Segment, no Mixpanel, no GA. | A third party would receive the search behaviour of every user — a privacy liability and a data-processing relationship to document. |
| **PostgreSQL, not Mongo.** Search analytics are relational and small. | Keeps the dependency surface unchanged. |
| **HMAC the query and the session.** | Frequency analysis without content retention. A keyed hash is not reversible without the key. |
| **Raw text only with explicit opt-in, and only above a k-anonymity threshold.** | |
| **90-day retention**, then a daily rollup into `search_queries_daily`. | Bounded storage. |
| **The click event carries the result id and rank, not the query.** | CTR by result and position without retaining the query. |

### Phase C — the metric definitions

| Metric | Definition | Source |
| --- | --- | --- |
| **Latency** | p50/p95/p99 end-to-end, split by kind | In-process timer + Observe |
| **Volume** | Queries/min, per kind | Counter |
| **Zero-result rate** | Queries returning 0 hits in every kind | `was_zero` |
| **CTR** | A result that was clicked | `clicked_kind` + `click_rank` |
| **Abandonment** | A search with no click and no follow-up query | Session heuristic; needs an idle signal from the web app |
| **Popular queries** | Most-issued normalised queries | Frequency over `query_hash`, k-gated |
| **Typo frequency** | Share of queries matched by typo tolerance rather than exactly | Needs the engine to report which ranking rule fired |
| **Autocomplete selection** | A suggestion was chosen vs. dismissed | The web app reports the chosen suggestion id |
| **Relevance quality** | Judged relevance of the top-k | **Human judgement against a fixed query set — a process, not a feature.** Build it before tuning. |
| **Indexing delay** | Source commit → document searchable | Timestamped at write and at index time |

**Two of these need care:** **[R]**

- **Typo frequency** needs the engine to tell you *why* a result matched. Meilisearch's ranking rules make it derivable. Without that signal it must be estimated by comparing the raw query against the matched tokens.
- **Relevance quality cannot be automated.** A fixed set of 50–100 queries with expected results, judged by a human on a regular cadence, is the only honest measure — and it has to be scheduled as one.

### Phase D — index health

| Signal | Alert condition |
| --- | --- |
| Indexing lag (oldest unprocessed job) | Above threshold |
| Dead-letter jobs | **Must be 0.** Any non-zero alerts. |
| Postgres ↔ engine count drift per entity | Non-zero |
| Engine health probe | Failing |
| Rebuild duration | Trending up |

---

# 11. Questions requiring clarification

> **The most important deliverable in this document.** Each question is one that genuinely needs a product or architectural decision from you, is not answerable from the code, and changes what gets built. They are grouped so that related decisions can be taken together.

## 11.A Scope and search functionality

**Q1. Is search available to logged-out visitors?**
Today every search endpoint requires a session. Anonymous search would be a scraping target needing its own abuse model, its own rate limits and its own privacy posture — and it would change the index's contents (unpublished, unverified records could be included for anonymous users only, or not at all). **Blocks: the whole API and index design.**

**Q2. Is search one global experience, or per-surface?**
Today: a header typeahead plus a `/search` page with three tabs. Should there be one grouped "everything" experience across people, institutions, organisations, posts, places and skills? **Blocks: the index count, the API shape and the UI work.**

**Q3. Must the existing search API keep working unchanged?**
The recommended engine migration keeps `GET /api/search` and `GET /api/search/suggest` byte-compatible (including the cursor format and field names) and adds new endpoints alongside. If you want the response shape to change — or want the engine's richer fields (headline, current role, skills, institution) exposed in search hits — that is a frontend-breaking change. **Blocks: Phase 1 of the implementation.**

**Q4. How many results per page, and is "Show more" the right interaction?**
Currently 15 by default, 30 max, keyset-paged, with a "Show more" button per tab. **Blocks: the engine's `limit`/`offset` behaviour and the UI.**

**Q5. Should the typeahead and the results page have the same capabilities?**
Today the typeahead cannot filter and the results page cannot suggest. A unified typeahead across six entity kinds will look different from today's three — is that acceptable?

**Q6. Is a "did you mean" / spelling-correction feature wanted, and does it need editorial control?**
A static synonym list, a user-suggested synonym list needing admin approval, or nothing? **Blocks: the alias table's workflow.**

## 11.B Searchable entities

**Q7. Which entities are in scope for launch — and is the institution directory a launch requirement?**
This is the highest-impact question in the document. The institution master has **0 rows** and institutions have **0 links from any profile**. If institutions are in launch scope, Phase 3 (master directory + ingestion + backfill) is **XL** and gates the rest. If they are not, the launch scope is people, organisations and posts only, and the work is roughly half. **Blocks: the entire roadmap.**

**Q8. Are locations a launch requirement, and at what granularity?**
Country/state/district/city/town/locality — which levels must be searchable at launch? And is "nearby" (radius search) in scope, or only "in this city"? Radius needs PostGIS; hierarchy-only does not. **Blocks: Phase 4.**

**Q9. Are skills a launch requirement, and does the skill vocabulary become canonical?**
`users.skills` is free text today, and the vocabulary lives in `skillCatalog.ts`. Making skills canonical changes what a person can type and how existing profiles are treated. **Blocks: the skills table and the backfill.**

**Q10. Should organisations get trading names / aliases?**
The local data shows one organisation under three spellings. A separate `organization_aliases` table solves it; a `legal_name` + `display_name` pair is simpler. **Blocks: the organisation schema.**

**Q11. Are "peer reviews" (rated, subject-scoped assessments) a thing I2HUB has, or is `post_comments` the whole story?**
The UI says "reviews"; the schema has a flat comment body with no title, subject or rating. **Are these two different concepts?** **Blocks: whether comments are a search entity at all.**

**Q12. What happens to a person's search visibility when they change `visibility`?**
Today a `custom`-visibility person is invisible in search **even to people permitted to see their profile** — stricter than the profile view. Should custom-visibility people become findable by permitted viewers? And when someone goes public→private, must the index remove them immediately, or is eventual consistency acceptable? **Blocks: the index's population and the privacy guarantee.**

## 11.C Language and regional search

**Q13. Is Tamil a launch requirement?**
No Indian government dataset publishes vernacular institution or place names, and OSM's `name:ta` coverage is sparse. Tamil support therefore means **curation**, not ingestion — a materially different cost. **Blocks: Phase 4's alias design and the location/institution data model.**

**Q14. What is the multilingual scope beyond Tamil — Hindi, or all 22 scheduled languages?**
Also changes the tokenizer choice and the language-detection strategy.

**Q15. Should English transliteration of Indian-language names be supported?**
"Trichy" ↔ "Tiruchirappalli" is a transliteration pair; "Chennai" ↔ "சென்னை" is a script pair. Both need different machinery.

**Q16. Should search accept a query in one language and match documents in another?**
Cross-language matching needs a translation layer or a shared concept index. **This is the single most expensive search feature and it is not in the current plan.** Please confirm it is out of scope.

## 11.D Ranking and relevance

**Q17. For posts, should relevance or recency be the default?**
Today recency is the only option, so a post matching perfectly but a year old is invisible. Making relevance the default changes what users see. **Recommendation: keep recency as the default, add "Most relevant" as an option.** **Blocks: Phase 7.**

**Q18. What should "relevance" mean for people?**
Proximity to the query, connection degree, shared institution, verified status, recency of activity, number of posts — which, and in what order? The engine cannot know the viewer's relationships, so this must be a decision about which signals the API applies on top of the engine's score. **Blocks: Phase 6.**

**Q19. For organisations and institutions, is verified a ranking boost, a filter, or both?**
And does a person with 500 connections outrank a more relevant match?

**Q20. Should a person's current role (title · organisation) be part of their search hit?**
The profile panel shows it as a pill; the search hit does not include it. **Blocks: the document shape.**

## 11.E Data ownership and migration

**Q21. Who owns the canonical institution record — I2HUB, or the government source?**
If UDISE+ / AISHE are the source of truth, I2HUB is a cache of them, and corrections flow one way. If I2HUB owns it, it needs a merge, dispute and takedown workflow. **This determines whether `recognised_institutions` is a mirror or a registry, and it changes the review tooling by an order of magnitude.** **Blocks: Phase 3.**

**Q22. How is a free-text education entry backfilled to a canonical institution — automatically, or only after review?**
The safe answer is an alias resolver with a confidence score: auto-link above a high threshold, queue the rest. **How high is "high"?** Auto-linking the wrong institution is visible and embarrassing; a low threshold multiplies the error.

**Q23. Should `user_employment.organisation_name` and `org_members` be reconciled, and which wins?**
Three overlapping models exist (`user_employment`, `org_members`, `org_affiliations`). One of them should become canonical. **This is a data-migration decision, not a schema one.**

**Q24. Should the organisation's own directory include unapproved organisations, for the owner to see only?**
Today only `status='approved'` organisations are searchable, so an organisation that has just registered is invisible even to its own admins. **This is a small but real product gap.**

## 11.F Infrastructure and operations

**Q25. Is there a production environment, and when?**
The repository contains **staging only**, and `docs/runbooks/deployment-rollback.md` is still marked DRAFT pending Infra's SSH secrets. **The search engine's deployment path cannot be finalised until this is settled.** Is a production environment planned for a specific point, or is staging the only target for now?

**Q26. Who runs the infrastructure — is there an ops team, or is it the developer?**
This decides how much operational complexity is acceptable. A JVM-based OpenSearch cluster that a single developer must run is a different proposition from one binary in a Compose file. **It is the strongest single input to the §6 decision.**

**Q27. What is the backup and disaster-recovery posture — and who owns it?**
**There is no backup script, no scheduled job and no restore runbook in the repository.** The recommended architecture leans on "the search index is rebuildable from PostgreSQL", which is only true if PostgreSQL is backed up. **Blocks: the production rollout.**

**Q28. Is there a monitoring stack, or should one be introduced?**
NestJS Observe is wired in but disabled for want of two environment variables. Is Observe acceptable, or is a Prometheus/Grafana stack planned? **Blocks: §10, and it decides whether search analytics go into Observe or into a bespoke table.**

**Q29. What are the real traffic numbers — registered users, MAU, concurrent users, search requests per second?**
**Every one of these is currently unknown.** The only figure in the repository is "assume 2M daily active users" in a proposed ADR, explicitly not measured. Without this, the engine cannot be sized and the capacity scenarios in §7.5 remain conditional. **Can you provide current numbers, or should Phase 1 instrument them first and size the engine afterwards?**

## 11.G Legal and licensing

**Q30. Is I2HUB, or will it become, a commercial product — and is the code ever redistributed?**
This is the licence fork. MIT (Meilisearch CE) vs GPL-3 (Typesense server) vs SSPL (MongoDB) vs Apache-2.0 (OpenSearch) all behave differently depending on whether I2HUB is run as a service, sold as software, or given away. **It also decides the Meilisearch EE question at 10M users (Q31).**

**Q31. Is a hosted I2HUB offered to third parties?**
If yes, MongoDB's SSPL §13 becomes directly relevant (it does not apply to internal-only use), and Elasticsearch's ELv2 rules it out entirely.

**Q32. May OSM data be used, and how must it be attributed?**
OSM is ODbL 1.0: attribution **and share-alike** on derived databases. The safest engineering answer is to keep OSM-derived geometry in a separate schema or database, but **whether a derived field re-triggers share-alike is a legal question, not an engineering one.** **Blocks: Phase 4.**

**Q33. Is the AISHE licence confirmed for commercial reuse and redistribution in a derived directory?**
The AISHE directory does not publish an explicit machine-readable licence the way `data.gov.in` does. **Blocks: Phase 3's ingestion.**

**Q34. Must the search index honour the erasure path formally?**
It almost certainly should — `account-deletion.service.ts` is a GDPR-grade flow — but making it an explicit release gate for the search index should be a decision, not an assumption. **Blocks: Phase 9.**

## 11.H Data that does not exist yet

**Q35. Should messaging be in scope, and where will it live?**
There is no message or conversation entity anywhere. If direct messaging is coming and will live in MongoDB, the §6 answer changes — because then MongoDB would hold a substantial share of searchable content and MongoDB-native search becomes a serious option rather than a curiosity. **A spec draft exists in the working tree; it is not built.**

**Q36. Is "jobs and opportunities" a search vertical or a post-type filter?**
Five of the fifteen post types already **are** jobs and opportunities (`job_opening`, `internship_opening`, `freelance_gig`, `funding_opportunity`, `mentor_opportunity`), and the brief lists jobs as "future". **Do you want a first-class vertical (its own table, its own browse experience, application and expiry semantics), or is filtering the existing post types enough for v1?**

**Q37. Are there other entity types planned that should be designed for in the index now?**
Modules are added frequently (the geo module is in the working tree right now). Does the index design need to anticipate named entities beyond the seven in §3?

## 11.I The five that block the most

If only five of these thirty-seven can be answered this week, these are the ones that unblock the most downstream work: **[R]**

| # | Question | Why it unblocks the most |
| --- | --- | --- |
| **Q7** | Is the institution directory in launch scope? | Decides whether the roadmap is 4 weeks or 12, and gates Phase 3. |
| **Q29** | What are the real traffic numbers? | Nothing can be sized without them. Every capacity statement in this document is conditional. |
| **Q30** | Commercial or non-commercial? | Decides Meilisearch CE vs EE, excludes or includes Typesense and Mongo-native search, and binds the 10M-user path. |
| **Q17** + **Q18** | Relevance vs recency for posts; what relevance means for people | These define the ranking rules, which is the core of the engine's value. |
| **Q13** | Is Tamil a launch requirement? | Changes the location and institution data model, not just its content. |

---

*End of document. Discovery only — no application code, schema, dependency, container, workflow or infrastructure was modified in producing it. The companion assessment is `docs/search/search-platform-discovery.md`.*
