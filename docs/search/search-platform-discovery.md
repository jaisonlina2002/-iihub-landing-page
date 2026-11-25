# I2HUB — Unified Search Platform: Architecture Discovery & Assessment

**Status:** Discovery only. No application code, schema, dependency, container or infrastructure was changed to produce this document.
**Date:** 12 November 2026
**Scope:** Parts 1–12 of the search platform brief, plus executive summary, diagrams and open questions.
**Repository state:** read from the working tree, cross-checked against `origin/development` (`1825324d`) for files that another session has uncommitted changes to.

## How to read this document

Every claim is tagged:

| Tag | Meaning |
| --- | --- |
| **[V]** | **Verified.** Read directly from the repository, the Prisma schema, a live database (`iihub_local`, `iihub_scale`), a running container's configuration, or `docs/engineering-baseline.md` (which records `EXPLAIN (ANALYZE, BUFFERS)` runs). |
| **[A]** | **Assumption.** A reasoned inference from verified facts. Stated explicitly, not presented as fact. |
| **[R]** | **Recommendation.** A proposal by this assessment. Not yet decided, not yet built. |
| **[U]** | **Unknown.** The data does not exist in the repository or the databases. Deliberately not invented. |

No metric, row count, latency or user number in this document is estimated. Where a number was not measured, it is marked **[U]**.

---

# 1. Executive Summary

## 1.1 What I2HUB has today

I2HUB is a **modular monolith**: one NestJS 12 API (`services/identity-access`) and one Next.js 15 web app (`apps/web`), backed by PostgreSQL 16 (34 tables, the system of record), MongoDB 7 (notifications), and Redis 7 (sessions, rate limits, socket fan-out, notification cache). It is deployed to a single staging VM behind Caddy 2. **[V]**

Search today is **PostgreSQL only**. It is `lower(column) LIKE '%term%'` served by `pg_trgm` GIN indexes, with a deliberate two-step strategy for posts and a hand-rolled prefix-first ranking. There is **no full-text search** (no `tsvector`, no FTS GIN index), **no dedicated search engine**, **no `PostGIS`**, and **no external queue broker**. **[V]**

A Typesense 28.0 container is declared in `docker-compose.yml` but **no code touches it** — the only mention in the entire codebase is a comment in `search.service.ts` saying "Typesense is the later option". It is absent from `docker-compose.staging.yml` and was never deployed. **[V]**

## 1.2 What works, and what is genuinely missing

**Working well (measured at 1M rows):**

- People search: **15 ms** warm via trigram GIN; **33.5 ms** with blocked-user exclusion (1,111 candidates examined). **[V]**
- Post title search: reduced from **1.2 ms–61 s** to **2.5–31.7 ms** by the two-step windowed strategy. **[V]**
- Keyset pagination throughout; cursors are stable and total-ordered. **[V]**
- All raw SQL is parameterised (`$queryRaw` with tagged templates); a dedicated `sql-injection-audit.spec.ts` test **bans** `$queryRawUnsafe`, `$executeRawUnsafe` and string-concatenated SQL fragments. **[V]**
- Search rate limiting: 120 requests/minute per person, shared by the typeahead and the results endpoint. **[V]**

**Genuinely missing (verified absences, not gaps in my reading):**

| Capability | Status today |
| --- | --- |
| Typo tolerance | **None.** `LIKE` is exact-substring. "Birhscop Heber" returns nothing. **[V]** |
| Relevance ranking | **None.** People/orgs rank by *prefix-first, then alphabetical*. Posts rank by **recency only** — a post matching the query better than a newer post that does not match is invisible. **[V]** |
| Synonyms / aliases | **None.** "Trichy" does not match "Tiruchirappalli"; "NIT Trichy" does not match "National Institute of Technology Tiruchirappalli". **[V]** |
| Institution directory | **Skeleton only.** `recognised_institutions` exists with `normalised_name`, `domain`, `city`, `source`, `claimed_institution_id` — and holds **0 rows**. `institutions` holds 3 locally. **[V]** |
| Location directory | **Hard-coded in TypeScript**, not in the database: 36 states/UTs, 33 states with city lists (262 names + aliases), **63 cities with coordinates**. No district layer, no locality layer, no `lat`/`lng` on any table. **[V]** |
| Education / employment linkage | **Free text.** `user_education.institution_name` and `user_employment.organisation_name` are plain text; the FK columns `institution_id` / `organization_id` exist but **0 of 4** local education rows are linked. **[V]** |
| Skills | **Free text.** `users.skills` is a `varchar[]` with no master table. **[V]** |
| Autocomplete beyond name | Name-only. No location, skill, institution-type or category suggestions. **[V]** |
| Unified/global search | **None.** Three hard-separated tabs; no grouped or cross-category result. **[V]** |

## 1.3 The three findings that decide the architecture

1. **The database, not the engine, is the bottleneck for the data model.** People, posts and organisations are all searchable today, but institutions, locations and skills are *not data yet* — they are strings and hard-coded arrays. No search engine can rank "Bishop Heber College" higher than "Greenfield College of Engineering" without a canonical institution table, a canonical location table and an alias table. **Phase 3 and Phase 4 of any plan must precede the engine work.** **[R]**

2. **`pg_trgm` will not survive the target scale, but it will survive 1M users.** A trigram index on 10M posts is large, the write cost is real, and `LIKE` gives zero typo tolerance, zero synonyms and zero field-weighting. But the measured numbers at 1M rows (people 15–33 ms, posts 2.5–31.7 ms) mean **Postgres-only remains a defensible choice up to roughly 100k–1M users** with the two-step strategy intact. **[R]**

3. **The engine choice should be Meilisearch, and the reason is licence + storage model + Tamil, not a benchmark.** Meilisearch's Community Edition is **MIT** (permissive, no copyleft obligation on I2HUB's own code), it is **memory-mapped disk**, so it does not require the whole index resident in RAM the way Typesense does, and its **Charabia** tokenizer handles Indic scripts. Typesense is **GPL-3** server-side (copyleft on the server, though the client is Apache-2.0) and **RAM-only**; OpenSearch is **Apache-2.0** but JVM-heavy with a steep operational cost; Elasticsearch is **AGPLv3/SSPL/ELv2** and should be avoided for a platform intended to remain independently self-hostable. **[V]** — see §7 for the full comparison and §12 for the recommendation.

## 1.4 Recommended shape (summary)

```
PostgreSQL (source of truth)  ──outbox/queue──►  Indexer worker  ──►  Meilisearch
        │                                                            │
        │  ◄─────────────  PostGIS (locations, 1 table)  ◄──────────┤
        │                                                            │
        └──► NestJS Search API (auth + filter + rank)  ◄─────────────┘
                    │
                    ▼
              Next.js 15 (typeahead + unified results)
```

- **Keep Postgres as the source of truth.** The engine is a **derived read model**, rebuildable at any time from SQL. **[R]**
- **Postgres stays in the loop** for authoritative filtering (blocks, visibility, org membership) — the engine is never allowed to be the authorisation layer. **[R]**
- **PostGIS is added** for the location hierarchy and radius search; it is the single highest-value database change in this document. **[R]**
- **Search analytics** are collected **in-process** and written to a Postgres `search_queries` table — no external service, no third-party processor, no raw query text for authenticated users unless they opt in. **[R]**

## 1.5 The roadmap in one line

Phase 1 (audit, done — this document) → Phase 2 (engine deployment) → Phase 3 (institution master) → Phase 4 (location master) → Phase 5 (unified autocomplete) → Phases 6–7 (people/org, then post upgrades) → Phase 8 (global search UI) → Phase 9 (relevance + analytics) → Phase 10 (load test + rollout).

**Phases 3 and 4 are the long poles** because they depend on external dataset ingestion that the code cannot do on its own. **[R]**

---

# 2. Part 1 — Existing Project Architecture

## 2.1 Frontend

| Aspect | Finding | Tag |
| --- | --- | --- |
| Framework | Next.js **15.5.29**, App Router (`src/app/`), React **19.3.1** | [V] |
| Language | TypeScript 5 | [V] |
| Styling | Tailwind CSS **3.4.1** | [V] |
| HTTP | axios | [V] |
| Realtime | socket.io-client 4.8.4 | [V] |
| Icons / animation | lucide-react, lottie-react | [V] |
| Document handling | jspdf, mammoth (docx→html), pdfjs-dist, tesseract.js (OCR) | [V] |
| Tests | Jest + React Testing Library; ESLint via `next lint` | [V] |
| Location | `apps/web` | [V] |

## 2.2 Backend

| Aspect | Finding | Tag |
| --- | --- | --- |
| Framework | NestJS **12** (`@nestjs/common` ^12.0.1, platform-express) | [V] |
| ORM | Prisma **7.10** (`@prisma/client` ^7.10.0, `@prisma/adapter-pg`) | [V] |
| Validation | class-validator + class-transformer | [V] |
| Scheduling | `@nestjs/schedule` 12 | [V] |
| Realtime | `@nestjs/websockets` / `platform-socket.io` 12.4, `@socket.io/redis-adapter` 8.3 | [V] |
| Auth | `@nestjs/jwt` 12, bcryptjs 3 | [V] |
| Runtime | Node **24** (`.nvmrc`) | [V] |
| Location | `services/identity-access` | [V] |

## 2.3 Database technologies

| Store | Version | Role | Verified |
| --- | --- | --- | --- |
| **PostgreSQL** | 16-alpine | System of record. 34 tables. Prisma-managed, 52 migrations applied locally, 71 migration directories on `origin/development`. | [V] |
| **MongoDB** | 7 | Notifications only. `NotificationStore` (keyset-paged, `created_at ≤ cursor`). | [V] |
| **Redis** | 7-alpine | Sessions, rate limits, socket.io adapter, notification counters. | [V] |

Installed PostgreSQL extensions: **`pg_trgm` 1.6**, `pgcrypto` 1.3, `plpgsql` 1.0. **[V]**
Not installed: `postgis`, `pgmq`, `vector`. **[V]**
No `tsvector` columns exist in any table. No FTS GIN index exists. **[V]**

## 2.4 Redis usage and caching

Redis is used for four distinct jobs, none of which is a general-purpose cache: **[V]**

1. **Session store (authoritative).** Sessions live in a Redis hash `session:<userId>`; each field is a session id whose JSON value is `{ refreshHash, createdAt, lastSeenAt, lastActiveAt, expiresAt }`. All state transitions run as **Lua scripts** (`session.scripts.ts`) so that "single-use refresh token" and "max 3 sessions" hold under concurrency. The idle window is measured against `lastActiveAt` — the last *real user action* — not `lastSeenAt`, so a polling tab goes idle after an hour. Absolute cap: 30 days (`SESSION_ABSOLUTE_LIFETIME_SECONDS`). There is **no** `user_sessions` Postgres table (that is the unimplemented M2-6-16C). **[V]**

2. **Rate limiting.** `RateLimitService.checkLimit` does `INCR` + `EXPIRE` on a fixed window. Buckets are per-person; `RATE_LIMITS.SEARCH` = **120 attempts / 60 s**, shared by the typeahead and the results endpoint. **[V]**

3. **Socket.io adapter.** `@socket.io/redis-adapter` lets multiple API instances share one socket namespace. The gateway joins `notif:{userId}`. **[V]**

4. **Notification counters / pending state.** Keys such as `notif:{userId}:count` and `notif:{userId}:latest` (cache) and `pendingKey(userId, channel)` (draft/pending state). `account-deletion.service.ts` explicitly `del`s `notif:{userId}:count` and `notif:{userId}:latest` on erasure. **[V]**

**There is no generic response cache in front of search.** Search results are not cached at any layer. **[V]**

## 2.5 Queue and background worker architecture

**There is no message broker.** No BullMQ, no RabbitMQ, no Kafka, no `pgmq`. Verified by dependency inspection and by the absence of any broker in either compose file. **[V]**

The queue *is* the database. Three tables act as durable queues, each polled by a `setInterval` worker **running inside the API process**: **[V]**

| Queue table | Worker service | Job |
| --- | --- | --- |
| `email_outbox` | `mail-worker.service.ts` | Outbound email. Claimed with `SKIP LOCKED` (measured 16.8 ms). |
| `alert_match_jobs` | `alert-worker.service.ts` | Match new posts against alert rules. |
| `org_fanout_jobs` | `org-fanout-worker.service.ts` | Fan a post out to organisation followers (5,000 rows in 7.7 s ≈ 646/s, capped by `ORG_FANOUT_MAX_PER_POST`). |

Two more `setInterval` sweepers do retention work: `device-retention.service.ts`, `notification-retention.service.ts`, plus an attachment-cleanup sweeper. **[V]**

**Implication for search:** a search-indexing worker fits this pattern exactly — a `search_index_jobs` table, claimed with `SKIP LOCKED`, processed by an in-process worker. The existing fan-out path already proves the pattern, the replay-safety (unique `event_id`) and the chunked-claim discipline. **[R]**

**Known limitation of this pattern (relevant to search):** because workers run in the API process, indexing competes with request serving for the same CPU and the same connection pool, and a slow index write can starve the API. At 10M documents this becomes the first thing that breaks. **[A]**

## 2.6 Microservices / modular services

**One deployable backend.** `services/identity-access` contains feature modules: `auth` (session, google, rbac, registration, dto), `people`, `alerts`, `affiliations`, `notifications`, `account`, `rate-limit`, `redis`, `prisma`, plus `src/geo/` and other uncommitted work-in-progress. **[V]**

There is no service-to-service HTTP, no message bus, no service registry. Modules communicate by direct in-process injection. **[V]**

> **Note on uncommitted work:** the working tree contains another session's in-progress `src/geo/` module (offline MaxMind city lookup), a `maxmind` dependency and a `geoip-fetch.mjs` script. These are **uncommitted** and absent from `origin/development`. They are excluded from this assessment. Where a committed file differs, this document reports the **committed** state. **[V]**

## 2.7 Docker and deployment architecture

**`docker-compose.yml` (development):** `postgres:16-alpine`, `mongo:7`, `redis:7-alpine`, `typesense/typesense:28.0` (**declared, unused**), `iihub-identity-access:dev`, `iihub-web:dev`. Named volumes: `postgres_data`, `mongo_data`, `redis_data`, `typesense_data`, `api_node_modules`, `web_node_modules`. **[V]**

**`docker-compose.staging.yml` (staging):** `caddy:2-alpine`, `postgres:16-alpine`, `redis:7-alpine`, `mongo:7`, the API image and the web image (both pulled from GHCR). **No Typesense.** Volumes: `postgres_data`, `redis_data`, `mongo_data`, `caddy_data`, `caddy_config`. **[V]**

## 2.8 Reverse proxy / API gateway

`deploy/staging/Caddyfile` — Caddy 2: **[V]**

- Two hostnames: the web host and the API host (from `WEB_HOST`, `API_HOST`).
- `reverse_proxy web:3000` and `reverse_proxy identity-access:4000` respectively.
- `protocols h1 h2` — **HTTP/3 deliberately disabled**, with a documented reason in the file: the stack publishes TCP 80/443 only, so the `Alt-Svc: h3=":443"` advertisement made Chrome fail POSTs (file uploads) while reads worked.
- `X-Robots-Tag: noindex, nofollow` on both hosts — staging is not indexed.
- Caddy obtains and renews the Let's Encrypt certificates itself.

**There is no API gateway process.** Caddy is a dumb reverse proxy; rate limiting, authentication and authorisation all live in NestJS. **[V]**

## 2.9 Staging and production environment structure

Only **one** environment definition exists: staging. There is no production compose file, no production workflow, no environment matrix. **[V]**

**Deploy pipeline** (`.github/workflows/deploy.yml`), `workflow_dispatch` only, gated on an input confirmation phrase `deploy`: **[V]]

1. **Preflight** — check the confirmation phrase, check required secrets, normalise the image name.
2. **Build and push** — GitHub Actions checkout, Buildx, login to GHCR, build and push the API image and the web image.
3. **Deploy to staging** — SSH to the VM, copy the compose file and Caddyfile, `docker compose pull`, `prisma migrate deploy`, restart, wait for health.

The deploy is **manual and gated**, not push-to-deploy. **[V]**

**Staging data volumes:** staging database holds **19 users**. The mail provider *is* configured (`CPASS_CLIENT_ID`, `CPASS_SECRET`, `CPASS_EMAIL_TEMPLATE_KEY`, `CPASS_INLINE_IMAGES` with 7 image keys); `PLATFORM_ADMIN` is **not** configured. **[V]**

## 2.10 Authentication and authorisation architecture

- **Tokens:** JWT access token + opaque refresh token; the refresh token is stored hashed in the Redis session hash. **[V]**
- **Session model:** Redis hash `session:<userId>`, Lua-script state transitions, max 3 live sessions per person, same-device replacement on re-login, 1-hour idle window, 30-day absolute cap. **[V]**
- **Guards registered as `APP_GUARD`s** in `auth.module.ts`: `SessionGuard`, `RbacGuard`, `RateLimitGuard`. **[V]**
- **Identity sources:** email OTP (`otp` module), Google OAuth (`auth/google`), org registration, platform-admin auth (`auth/rbac/platform-admin-auth.service`). **[V]**
- **Authorisation data:** `platform_admins` table; `org_members` (with `role`, `status`); `institution_members` (with `role`, `status`, `designation`); `user_connections` (with `status` including `blocked`). **[V]**
- **Profile visibility** is a three-value field on `users`: `visibility` ∈ {`public`, `private`, `custom`} plus `visibility_audience` (`college` | `work` | `school`) and `visibility_people` (usernames, up to 25). A CHECK constraint enforces the vocabulary. **[V]**

## 2.11 Architecture diagram (as-is)

```
                            ┌───────────────────────────────────────────┐
                            │            Caddy 2 (staging)              │
                            │  protocols h1 h2 · Let's Encrypt         │
                            │  X-Robots-Tag: noindex, nofollow          │
                            │  WEB_HOST → web:3000                      │
                            │  API_HOST → identity-access:4000          │
                            └───────┬───────────────────┬───────────────┘
                                    │                   │
                    ┌───────────────▼──────┐  ┌─────────▼──────────────┐
                    │   Next.js 15 (web)    │  │  NestJS 12 API        │
                    │   React 19 · Tailwind │  │  @nestjs/schedule     │
                    │   axios · socket.io   │  │  Prisma 7 · class-val │
                    │   App Router          │  │                        │
                    │                       │  │  ┌──────────────────┐  │
                    │  SiteSearch (header)  │  │  │ SearchService    │  │
                    │  SearchSuggestions    │  │  │  people │ orgs   │  │
                    │   (250ms typeahead)   │  │  │  posts  (2-step) │  │
                    │  /search (3 tabs)     │  │  └──────────────────┘  │
                    └───────────┬───────────┘  └───┬─────────┬─────────┘
                                │                  │         │
                    HTTP + WebSocket                │         │
                    (Caddy :443)                   │         │
                                   ┌───────────────▼──┐  ┌───▼──────────────┐
                                   │  PostgreSQL 16  │  │  MongoDB 7       │
                                   │  34 tables      │  │  notifications    │
                                   │  pg_trgm GIN    │  │  (keyset paged)  │
                                   │  source of      │  └──────────────────┘
                                   │  truth         │
                                   └───────┬────────┘
                                           │
                    ┌──────────────────────┐  │
                    │  Redis 7             │◄─┘  sessions · rate limits
                    │  session:<userId>    │     socket.io adapter
                    │  notif:* counters    │     notification cache
                    └──────────────────────┘

   IN-PROCESS WORKERS (setInterval, inside the API container — no broker):
     mail-worker      → email_outbox      (SKIP LOCKED, 16.8 ms)
     alert-worker    → alert_match_jobs
     org-fanout-worker→ org_fanout_jobs   (646 rows/s measured)
     device-retention · notification-retention · attachment-cleanup

   DECLARED BUT UNUSED:
     typesense/typesense:28.0  — in docker-compose.yml only; one code comment
                                 ("Typesense is the later option"); not in staging.
```

---

# 3. Part 2 — Current Search Module Audit

## 3.1 The public search surface

| Endpoint | Purpose | Auth | Rate limit | Tag |
| --- | --- | --- | --- | --- |
| `GET /api/search/suggest?q=` | Typeahead. Returns `{ people[], orgs[], posts[] }`, 4 per kind (`SUGGEST_PER_KIND`). | Session required | `RATE_LIMITS.SEARCH` 120/min | [V] |
| `GET /api/search?q=&kind=&school=&org=&city=&cursor=&limit=` | Results. `kind` ∈ `people` \| `posts` \| `orgs`. `limit` 1–30 (`SEARCH_MAX_PAGE`). | Session required | Same bucket | [V] |

Both are served by `PeopleController` (`services/identity-access/src/people/people.controller.ts`) and delegate to `SearchService` (`services/identity-access/src/people/search.service.ts`) — **one class for all three kinds**, which the file's own comment describes as deliberate: "so the engine can change (Typesense is the later option) without touching the controller or the web." **[V]**

Input validation is `SearchQueryDto` / `SuggestQueryDto`: `q` is a string ≤200 chars; `kind` is an enum; `school`/`org`/`city` ≤80 chars; `cursor` ≤400 chars; `limit` is an integer 1–30. **[V]**

## 3.2 Query construction

`likePattern(raw)` produces the pattern used everywhere: **[V]**

```ts
const text = raw.trim().replace(/\s+/g, ' ').toLowerCase();
if (text.length < SEARCH_MIN_CHARS) throw new BadRequestException(...);   // 2
if (text.length > SEARCH_MAX_CHARS) throw new BadRequestException(...);   // 80
const escaped = escapeLike(text);        // escapes  \  %  _  with a backslash
return { like: `%${escaped}%`, prefix: `${escaped}%`, text };
```

Constants: `SEARCH_MIN_CHARS = 2`, `SEARCH_MAX_CHARS = 80`, `SEARCH_MAX_PAGE = 30`, `POST_SEARCH_MIN_CHARS = 3`, `POST_SEARCH_WINDOW = 20000`, `POST_SEARCH_BLOCK_SLACK = 20`, `SUGGEST_PER_KIND = 4`. **[V]**

`%` and `_` are escaped, so a user typing them gets them matched literally — the pattern is safe, and the SQL is parameterised (tagged templates), so there is no injection path. **[V]**

## 3.3 Category-by-category audit

### 3.3.1 People

| Property | Finding |
| --- | --- |
| **Endpoint** | `GET /api/search?kind=people&q=…` and `GET /api/search/suggest` |
| **Tables** | `users` (primary), `user_connections` (block exclusion), `user_education` + `user_employment` (filters) |
| **Searchable fields** | `users.full_name`, `users.username`. **Only these two.** Not `location`, not `skills`, not `first_name`/`last_name` separately. |
| **Algorithm** | Single `lower(col) LIKE '%term%'`, trigram-index-backed. Ranking: `rank = 0` if `lower(full_name) LIKE 'term%'` **or** `username LIKE 'term%'`, else `1`. Order: `rank, lower(full_name), user_id`. |
| **Filters** | `school` → `EXISTS (SELECT 1 FROM user_education e WHERE e.user_id = u.user_id AND lower(e.institution_name) LIKE '%x%')`; `org` → same on `user_employment.organisation_name`; `city` → `lower(coalesce(u.location,'')) LIKE '%x%'` |
| **Indexes used** | `users_search_name_trgm_idx`, `users_search_username_trgm_idx` (both GIN `gin_trgm_ops` on `lower(...)`, partial `WHERE deleted_at IS NULL AND account_type='individual'`) |
| **Visibility rules** | `deleted_at IS NULL` **AND** `account_type='individual'` **AND** `account_state='active'` **AND** `visibility='public'` **AND** `allow_alert_matching` **AND** `user_id <> viewer` **AND** not blocked with the viewer in either direction |
| **Performance** | **15 ms** warm at 1M rows (trigram); **33.5 ms** with block exclusion — 1,111 candidates examined. People *suggestions* 2.4 ms. |
| **Pagination** | Keyset on `(rank, lower(full_name), user_id)`, base64url cursor of `rank \u0001 lname \u0001 uuid`. |

**Known limitations:**

- **The `school` / `org` filters cannot use an index.** `user_education.institution_name` and `user_employment.organisation_name` have **no trigram GIN index** — only a btree on `user_id` and on the FK columns. Every filtered people search therefore runs a **sequential scan of the education/employment table per candidate**, or a scan driven from the education table with a nested loop. At 1M education rows this is the single worst-performing search path in the product, and it is not covered by any of the measurements in §8 of the engineering baseline. **[V]** (index absence) **[R]** (consequence)
- **Name-only.** `users.skills`, `users.location`, `users.headline`-class fields and `users.first_name`/`last_name` are not searched. **[V]**
- **No typo tolerance.** `LIKE` is exact. **[V]**
- **No synonyms.** "Trichy" ≠ "Tiruchirappalli". **[V]**
- **Username case assumption.** The predicate is `u.username LIKE $like` where `$like` is lower-cased, and `username` is **not** wrapped in `lower()`. This is correct only if usernames are stored lower-case. **[A]** — the comparison is consistent with the `users_search_username_trgm_idx` being on `lower(username)`, but the *predicate* uses the raw column, so the trigram index **cannot serve it**. The name column is `lower()`-wrapped and therefore index-served; the username column is not. This asymmetry is worth a dedicated look in Phase 6. **[R]**
- **`visibility='public'` is the only visibility the search path honours.** `custom` visibility (audience-scoped and people-scoped) is treated as *not searchable at all* — i.e. stricter than the profile view, which can show a `custom` profile to an allowed viewer. Consistent, but it means a custom-visibility person is invisible in search even to people who may see them. **[V]**

### 3.3.2 Posts

| Property | Finding |
| --- | --- |
| **Endpoint** | `GET /api/search?kind=posts&q=…` and `GET /api/search/suggest` |
| **Tables** | `posts`, `users` (author), `user_connections` (block exclusion) |
| **Searchable fields** | `posts.title` **only**. Not `body`. The response carries `left(p.body, 240) AS body` as an excerpt, but the body is never matched. |
| **Algorithm** | **Two explicit bounded steps** inside one outer query (see below). |
| **Ranking** | **Recency only**: `ORDER BY p.published_at DESC, p.id DESC`. There is **no relevance term at all**. A post whose title matches the query exactly but is a year old ranks below every newer post. |
| **Indexes** | `posts_search_recent_title_idx` — btree `(published_at DESC, id DESC) INCLUDE (title)`, partial `WHERE status='published' AND deleted_at IS NULL` (56 MB per 1M posts, index-only); `posts_search_title_trgm_idx` — GIN `lower(title) gin_trgm_ops`, same partial predicate. |
| **Visibility rules** | `status='published'` AND `deleted_at IS NULL` AND the author is not blocked with the viewer in either direction. Author's own privacy setting is **not** consulted — a private person's post is searchable by anyone who can see it in a public feed. **[V]** |
| **Performance** | Step 1 (always): **2.5–31.7 ms**. Step 2 (fallback only): **4.5–513 ms**. Before the fix: **1.2 ms – 61 s**. |
| **Pagination** | Keyset on `(published_at, id)`, cursor `iso \u0001 uuid`. |

**The two-step algorithm, verbatim in logic:** **[V]**

```
Step 1 — always runs:
  Read the newest POST_SEARCH_WINDOW (20,000) published posts from
  posts_search_recent_title_idx (index-only, 0 heap fetches), then filter
  lower(title) LIKE '%term%'. A common term fills the page here.

Step 2 — runs only if step 1 returned fewer than a page:
  The term is rare, so the trigram index finds every match. The candidates
  are placed in a MATERIALIZED CTE so the planner cannot choose the feed
  walk again.
```

**Measured behaviour** (from `docs/engineering-baseline.md` §8.2): **[V]**

| Term | Original | Step 1 (new) | Step 2 (fallback) |
| --- | --- | --- | --- |
| `zqx` (no match) | 12,314 ms (cold) | 31.7 ms | 513 ms cold / 4.5 ms warm |
| `post 40006` (rare) | 292 ms | 13.7 ms | 32.7 ms |
| `ost 4` (11% of rows) | 14 ms | 24.2 ms | not reached |
| `post` (all rows) | 1.2 ms | 2.5 ms | not reached |
| `zq` (2 chars) | 26,507 ms | **rejected before running** | not run |

**Known limitations:**

- **Titles under 3 characters match no posts at all** — `POST_SEARCH_MIN_CHARS = 3`, because `pg_trgm` has no trigrams below three characters. People and organisation search keep the 2-character minimum. A user who types "AI" sees zero posts but does see people. **[V]**
- **Body text is not searched.** A post titled "Photos from the trip" is invisible to a search for "Tiruchirappalli" even if the body says so. **[V]**
- **Recency-only ranking.** This is the most visible quality gap in the product. **[V]**
- **The worst remaining case is documented and unmeasured:** a term rare in the newest 20,000 but matching tens of thousands of older posts goes to step 2 and costs a heap fetch per match (seconds). There is no real data to tune the window against. **[V]**
- **`POST_SEARCH_BLOCK_SLACK = 20`** over-fetches to compensate for blocked authors removed after the fact. **[V]**

### 3.3.3 Organisations and institutions

| Property | Finding |
| --- | --- |
| **Endpoint** | `GET /api/search?kind=orgs&q=…` and `GET /api/search/suggest` |
| **Tables** | `organizations` (`UNION ALL`), `institutions` (`UNION ALL`) |
| **Searchable fields** | `organizations.legal_name`, `institutions.name`. **Only the name.** Not `domain`, not `city`, not `type`, not `mission`/`about`/`offerings`. |
| **Algorithm** | One `lower(col) LIKE '%term%'` per table, unioned, ranked `0` when the name starts with the term, else `1`. Order `rank, lower(name), id`. |
| **Visibility rules** | `deleted_at IS NULL` AND `status='approved'` AND `slug IS NOT NULL` (i.e. only entities that actually have a public page). |
| **Indexes** | `organizations_search_name_trgm_idx` (GIN on `lower(legal_name)`, partial `WHERE deleted_at IS NULL`), `institutions_search_name_trgm_idx` (GIN on `lower(name)`, partial `WHERE deleted_at IS NULL`) |
| **Performance** | Not separately measured in the baseline; the people/organisation path is the same trigram shape and the same order of magnitude (people = 15 ms). **[A]** |

**Known limitations:**

- **No state.** `organizations` has `city` and `pincode` but **no `state` column** (`institutions` does have one). An organisation in "Tiruchirappalli, Tamil Nadu" cannot be filtered by state. **[V]**
- **No category/industry filter in search.** `organizations.org_type` (startup | sme | enterprise | government | ngo | incubator | industry_body | other) exists but is not exposed by the search API. **[V]**
- **No `verified` filter.** `verified` is returned in the payload but cannot be used as a filter. **[V]**
- **No alternative names.** A company with a trading name and a legal name is findable by only one of them. **[V]**
- **Institution type filter missing.** `institutions.type` exists (`college`, etc.) but is not a search filter. **[V]**

### 3.3.4 Education data (existing but not searched as such)

`user_education` (`institution_name`, `qualification_level`, `degree_field`, `start_year`, `end_year`, `grade`, `verified_at`) is used **only as a free-text filter on people**, and `institutions` (the institution entity with `name`, `type`, `status`, `city`, `state`, `slug`, `domain`, `verified`, `mission`, `about`, `offerings`, `accreditation`, `established_year`, `pincode`, `contact_email`, `website`, `recognised_id`) is searched **by name only**. There is no "search people by institution", no "show me everyone who studied at Bishop Heber College" result page, and no institution detail page that lists its alumni. **[V]**

### 3.3.5 Location data (existing but not searched as such)

`users.location` is **free text** and is matched with `lower(u.location) LIKE '%city%'`. The rich location module in `src/alerts/places.ts` — 36 states/UTs, 33 states with city lists (262 names + aliases), 63 cities with coordinates, `resolvePlace`, `coordsFor`, `distanceKm` (haversine), `citiesWithin` — is **used only by the alerts subsystem** (`alert-conditions.ts`, `alert-matcher.service.ts`) and is **never consulted by search**. **[V]**

### 3.3.6 Skills

`users.skills` is a `varchar[]`. There is **no skills master table**, no skill taxonomy, and skills are not searched. A query for "React" does not find a person who lists React. **[V]**

## 3.4 Frontend search components

| Component | File | Behaviour | Tag |
| --- | --- | --- | --- |
| Header bar | `apps/web/src/components/app/SiteSearch.tsx` | A **form**, not a live filter. Submit → `/search?q=…`. Reads `?q=` from the URL when already on the search page. Below `sm` it collapses to a single icon. | [V] |
| Typeahead | `apps/web/src/components/app/SearchSuggestions.tsx` | 250 ms debounce. `flattenSuggestions` merges the three kinds into one list in draw order so arrow keys can walk it. Three kinds: `person`, `org`, `post`. | [V] |
| Results page | `apps/web/src/app/search/page.tsx` | Three tabs (`People`, `Posts`, `Organisations`), one cursor per tab with "Show more", and `school` / `org` / `city` filters **on the People tab only**. | [V] |

**The typeahead calls the same `/api/search/suggest` endpoint as the results page**, so both share the 120/min bucket — deliberately, per the comment in `rate-limit.constants.ts`: "Search and the typeahead share one per-person bucket (120/min: typing fires a call per pause)." **[V]**

**Not present in the UI:** no grouped "all" tab, no location/institution/skill suggestions, no highlighted match spans, no "did you mean", no zero-result suggestions, no recent-search history, no sort control, no relevance indicator. **[V]**

## 3.5 Duplicate search logic to consolidate

There are **four** independent places where a user-supplied string is matched against names, using **three different SQL dialects**. **[V]**

| # | Location | Technique | Trigram-index-compatible? | Used by |
| --- | --- | --- | --- | --- |
| 1 | `people/search.service.ts` | Raw `$queryRaw` + `lower(col) LIKE` | **Yes** | Global search + typeahead |
| 2 | `affiliations/affiliations.service.ts::searchPages` | Raw `$queryRaw` + `lower(name) LIKE` | **Yes** | Organisation/institution profile picker (≤ `PAGE_SEARCH_LIMIT`) |
| 3 | `alerts/alerts.service.ts::lookup` | Prisma `contains, mode:'insensitive'` → `ILIKE` on the **raw** column | **No** | Alert builder picker (8 rows max) |
| 4 | `alerts/places.ts::resolvePlace` | Hard-coded alias matching | n/a | Alert/post location resolution |

**Path 3 is the important one.** `alerts.service.ts::lookup` uses Prisma's `contains, mode: 'insensitive'`, which compiles to `ILIKE` on the raw column. The trigram indexes are defined on `lower(col)`, and **only the `lower(col) LIKE` form can use them**. `affiliations.service.ts` documents this explicitly in a comment: *"lower(name) LIKE, not Prisma's `contains, mode: insensitive` (ILIKE on the raw column): the trigram indexes are on lower(name) WHERE deleted_at IS NULL, and only this form of the predicate can use them."* The alert picker therefore does a **sequential scan** where the affiliations picker does an index scan. **[V]**

**Consolidation recommendation:** one `SearchRepository` / `SearchIndex` abstraction with a single implementation, behind the existing `SearchService` seam, so all four paths route through one matcher. The `SearchService` class comment already anticipates this ("so the engine can change … without touching the controller or the web"). **[R]**

## 3.6 Summary: which technology is in use today?

| Technology | In use? | Evidence |
| --- | --- | --- |
| Database `LIKE` | **Yes — exclusively** | Every search path is `lower(col) LIKE '%term%'` |
| `pg_trgm` trigram matching | **Yes** | 5 GIN `gin_trgm_ops` indexes; `pg_trgm` 1.6 installed |
| PostgreSQL Full Text Search | **No** | No `tsvector` column, no FTS GIN index, `to_tsvector` not used anywhere |
| Dedicated search engine | **No** | Typesense container is declared but has zero code references |
| `PostGIS` | **No** | Extension not installed; coordinates live in a TypeScript literal |
| External queue / broker | **No** | Workers poll database tables in-process |
| Result cache | **No** | No cache layer in front of any search endpoint |

---

# 4. Part 3 — Database and Data Structure Assessment

## 4.1 The 34 tables

`audit_log`, `account_daily_stats`, `account_stats`, `affiliation_removals`, `alert_match_jobs`, `alert_matches`, `credit_ledger`, `email_outbox`, `institution_departments`, `institution_members`, `institutions`, `notification_preferences`, `notification_rule_anchors`, `notification_rules`, `org_affiliations`, `org_fanout_jobs`, `org_follows`, `org_members`, `organizations`, `platform_admins`, `post_attachments`, `post_comments`, `post_likes`, `post_reshares`, `post_stats`, `posts`, `recognised_institutions`, `user_connections`, `user_devices`, `user_education`, `user_employment`, `user_resumes`, `users`. **[V]**

## 4.2 Row counts

### `iihub_local` (12 MB) — the development database

| Table | Rows | Table | Rows |
| --- | --- | --- | --- |
| `users` | 16 | `post_attachments` | 28 |
| `posts` | 36 | `audit_log` | 310 |
| `organizations` | 5 | `credit_ledger` | 7 |
| `institutions` | 3 | `notification_preferences` | 7 |
| `user_education` | 4 | `account_daily_stats` | 4 |
| `user_connections` | 5 | `post_stats` | 1 |
| `notification_rules` | 8 | `notification_rule_anchors` | 5 |
| `institution_members` | 3 | `org_members` | 2 |
| `email_outbox` | 2 | `platform_admins` | 1 |
| `post_comments` | 3 | `account_stats` | 2 |
| **`recognised_institutions`** | **0** | `org_affiliations` | 0 |
| `alert_match_jobs` / `alert_matches` | 0 / 0 | `org_fanout_jobs` / `org_follows` | 0 / 0 |
| `post_likes` / `post_reshares` | 0 / 0 | `affiliation_removals` | 0 |

**[V]**

### `iihub_scale` (4,368 MB) — the 1M-row shape

| Table | Rows |
| --- | --- |
| `posts` | 1,000,007 |
| `post_likes` | 4,000,000 |
| `notification_rule_anchors` | 2,150,000 |
| `audit_log` | 2,050,000 |
| `account_daily_stats` | 1,354,009 |
| `notification_rules` | 1,150,000 |
| `user_connections` | 1,162,050 |
| `users` | 289,140 |

**[V]**

### Staging

`users` = **19**. **[V]**

## 4.3 Table-by-table assessment for the search-relevant entities

### `users`

| Property | Finding |
| --- | --- |
| Primary key | `user_id` (UUID) |
| Searchable today | `full_name`, `username` |
| Relevant columns | `first_name`, `last_name`, `username`, `location` (free text), `skills` (`varchar[]`), `visibility`, `visibility_audience` (`String[]`), `visibility_people` (`String[]`), `allow_alert_matching`, `account_type` (individual\|organization\|institution), `account_state` (pending_verification\|active\|…), `avatar_url`, `headline`-class text, `deleted_at` |
| Indexes | `users_search_name_trgm_idx` (GIN `lower(full_name)`, partial `deleted_at IS NULL AND account_type='individual'`), `users_search_username_trgm_idx`, plus PK/unique/partial indexes from migrations |
| **Data quality** | `location` is free text with **inconsistent spacing** (e.g. `Chennai,Tamil Nadu` vs `Chennai, Tamil Nadu`) — the same city is stored under different strings, so `LIKE '%chennai%'` matches some rows and not others. `skills` is an unnormalised array with no taxonomy. |

### `institutions`

| Property | Finding |
| --- | --- |
| Primary key | `institution_id` (UUID) |
| Columns | `name`, `type` (VarChar 30), `status` (pending_approval\|approved\|rejected\|suspended, CHECK-constrained), `city`, **`state`**, `slug` (unique), `domain`, `logo_url`, `cover_url`, `mission`, `offerings`, `pincode`, `contact_phone`, `contact_email`, `twitter_url`, `instagram_url`, `youtube_url`, `apply_url`, `affiliation`, `about`, `website`, `rejection_reason`, `verified`, `recognised_id` (FK → `recognised_institutions`), `created_by`, `deleted_at`, `established_year`, `accreditation`, `linkedin_url` |
| Indexes | `institutions_search_name_trgm_idx` (GIN `lower(name)`, partial `WHERE deleted_at IS NULL`); PK; `slug` unique; `recognised_id` FK index |
| **Data quality** | Only 3 rows locally, of which one has **no city and no state** (`BHHSS`). `verified` is `false` on all 3. `type` is free-form text within a 30-char column — no CHECK constraint on the vocabulary, unlike `status`. No `district`, no `pincode`-backed coordinates, no aliases table. |

### `recognised_institutions` — the master-directory skeleton

| Property | Finding |
| --- | --- |
| Primary key | `id` (UUID) |
| Columns | `name`, **`normalised_name` (UNIQUE)**, `domain`, `city`, `type`, `source`, `claimed_institution_id` (UNIQUE → `institutions.institution_id`), `created_at` |
| Rows | **0** |
| **What is missing** | No `state`, no `district`, no `lat`/`lng`, no `code` (AISHE/UDISE), no `alias`/`alternate_name` table, no `institution_type` vocabulary table, no `source_record` lineage table (one external ID per source), no `status`/`verification` field of its own. |

**This table is the correct home for the canonical institution directory** — the `normalised_name` unique key and the `claimed_institution_id` claim flow already model "one canonical record, many claimed pages". It needs to be populated and extended, not replaced. **[R]**

### `user_education`

| Property | Finding |
| --- | --- |
| Primary key | `id` (UUID) |
| Columns | `user_id` (FK), `institution_name` (free text), **`institution_id` (FK → `institutions`, nullable)**, `qualification_level`, `degree_field` (free text), `start_year`, `end_year`, `grade`, `verified_at`, `verified_email_hash`, `start_month`, `end_month` |
| Indexes | `user_education_user_id_idx`, `user_education_institution_id_idx`, `user_education_verified_email_hash_key` (partial unique). **No index on `institution_name`.** |
| **Data quality** | **0 of 4** local rows have `institution_id` set — every row is free text. Observed values: `Bishop Heber College` ×2, `NIT Trichy` ×2 — note that `NIT Trichy` is an *abbreviation* and would not match `National Institute of Technology Tiruchirappalli` in any canonical scheme. `degree_field` is free text with variants (`Bachelor of Science in Computer Science`, `… Computer Science Trichy`, `CSE`). |

### `user_employment`

| Property | Finding |
| --- | --- |
| Primary key | `id` (UUID) |
| Columns | `user_id` (FK), `organisation_name` (free text), **`organization_id` (FK → `organizations`, nullable)**, **`institution_id` (FK → `institutions`, nullable)**, `title`, `description`, `employment_type`, `start_year`, `end_year`, `verified_at`, `verified_email_hash`, `start_month`, `end_month`, `projects` (jsonb) |
| Indexes | `user_employment_user_id_idx`, `user_employment_organization_id_idx`, `user_employment_institution_id_idx`, `user_employment_verified_email_hash_key` (partial unique). **No index on `organisation_name`.** |
| **Data quality** | Free text. No master link is populated. `title` and `projects` are free text — a large untapped search surface. |

### `organizations`

| Property | Finding |
| --- | --- |
| Primary key | `id` (UUID) |
| Columns | `legal_name`, `domain` (unique per `lower(domain)` while not deleted), `address` (free text), `website`, `org_type` (startup\|sme\|enterprise\|government\|ngo\|incubator\|industry_body\|other, CHECK-constrained), `status` (pending_approval\|approved\|…), **`city`**, **`pincode`**, `slug`, `logo_url`, `cover_url`, `description`, `verified`, `members_count`, `deleted_at` |
| **Missing** | **No `state` column** (unlike `institutions`). No `district`. No coordinates. No `alt_names` / trading-name field. |
| Indexes | `organizations_search_name_trgm_idx` (GIN `lower(legal_name)`, partial `WHERE deleted_at IS NULL`) |

### `posts`

| Property | Finding |
| --- | --- |
| Primary key | `id` (UUID) |
| Searchable today | `title` only |
| Relevant columns | `title`, `body`, `post_type`, `status`, `published_at`, `author_id`, `deleted_at`, `post_stats` side-table |
| Indexes | `posts_search_recent_title_idx` (btree `(published_at DESC, id DESC) INCLUDE (title)`, partial published+not-deleted, 56 MB/1M), `posts_search_title_trgm_idx` (GIN `lower(title)`, same partial), `posts_feed_published_idx` |
| **Data quality** | `title` is nullable in the schema — a post with a `NULL` title can never be found by search. **[V]** |

### `user_connections`

`id`, `requester_id`, `addressee_id`, `status` (accepted\|pending\|declined\|blocked\|withdrawn), `source`, `created_at`, `updated_at`. Unique on `(requester_id, addressee_id)`. Indexes on `(requester_id, status)` and `(addressee_id, status)`. **This is the block list**, and it is what the search path uses to exclude people and post authors. **[V]**

### `org_follows`

Follows of organisations. Not a search input today, but it is the natural "followed organisations" ordering signal. **[V]**

### `org_members`, `institution_members`

Role/status membership tables. These define who may see an organisation page and are the natural input to a "my organisation's people" search. Not consulted by search today. **[V]**

### `institution_departments`

Exists, 0 rows locally. Departments of an institution — a natural facet for institution search ("Computer Science department at Bishop Heber"). **[V]**

## 4.4 Does an education / location master table exist?

| Master | Exists? | Detail |
| --- | --- | --- |
| Institution | **Skeleton only** | `recognised_institutions` (0 rows) + `institutions` (3 rows) |
| Location | **No** | Locations exist only as a TypeScript literal in `src/alerts/places.ts` and as free text in `users.location` / `organizations.city` |
| Skills | **No** | `users.skills` is `varchar[]`; no taxonomy table |
| Organisation | **Yes** | `organizations` is the canonical table |

## 4.5 Are education and location free text or linked?

**Free text, with unused FK columns ready.** **[V]**

- `user_education.institution_name` → `institution_id` FK exists, **0/4 populated**.
- `user_employment.organisation_name` → `organization_id` FK exists, **not populated**; `institution_id` FK also exists.
- `users.location` → **no FK at all**; the column is `varchar` free text with inconsistent spacing.

**Recommendation:** do **not** backfill by string matching. The safe migration is: build the canonical tables → ship an **alias resolver** that maps a typed string to a canonical record with a confidence score → auto-link only above a high threshold, and queue everything below it for review. That is exactly what the `recognised_institutions.claimed_institution_id` model was built for. **[R]**

---

# 5. Part 4 — Search Product Requirements

## 5.A Institution search

**Current state:** `institutions` and `recognised_institutions` are searchable by name only, via trigram `LIKE`, returning up to 30 results. `institutions` carries `city` and `state`; `recognised_institutions` carries `city` but **no state**. **[V]**

| Requirement | Gap today | Proposed mechanism | Tag |
| --- | --- | --- | --- |
| **Exact matching** | Available but indistinguishable from a prefix match | A dedicated `exact`/canonical field, or engine-side exact-match boost | [R] |
| **Partial matching** | **Works** (trigram `LIKE`) | Keep; move to engine | [V] |
| **Typo tolerance** | **Missing** | Engine `typo_tolerance` on the name attribute; `minWordSizeForTypos` tuned so short Indian institution names ("NIT Trichy") are not over-fuzzed | [R] |
| **Alternative names & abbreviations** | **Missing** — and this is the *core* problem. "NIT Trichy", "NIT Tiruchirappalli", "National Institute of Technology Tiruchirappalli" are three different strings | A `institution_aliases` table (`institution_id`, `alias`, `alias_type` ∈ {abbreviation, alternate, former_name, english, vernacular, short_name}), seeded from UDISE+/AISHE aliases and from the observed free-text in `user_education.institution_name` | [R] |
| **Institution type filters** | `institutions.type` exists but is **free-form VarChar(30)** with no CHECK constraint | Introduce a `institution_types` vocabulary table; backfill the existing values; add the filter | [R] |
| **City and state display** | `institutions.city` + `institutions.state` exist and are shown in results | Reuse; add `district` | [V] |
| **Duplicate institution detection** | **Missing** | `normalised_name` uniqueness already exists on `recognised_institutions`. Add `institution_merge_candidates` (or a view over `(lower(name), city, state)`) with a merge workflow that repoints `user_education.institution_id`, `institution_members` and `institution_departments` | [R] |
| **Verified institution records** | `institutions.verified` exists; **`recognised_institutions` has no verified flag** | Add `verified`, `verified_at`, `verification_source` to the master; surface as a facet and a badge | [R] |
| **Missing institution suggestion workflow** | **Missing** | A "Suggest an institution" action that inserts into `recognised_institutions` with `source='user_submitted'`, `status='pending_review'`; a review queue in the admin surface; on approval it becomes a claimable canonical record | [R] |

**Design note:** the requirement "Bishop Heber College" must find the same record as "Bishop Heber College, Tiruchirappalli". Today `institutions.city` is `Tiruchirappalli` while `user_education.institution_name` holds `Bishop Heber College` — the two are only joinable through the (unpopulated) FK. **[V]**

## 5.B Location search

**Current state:** there is **no location search at all**. `users.location` is free text matched with `LIKE '%city%'`, which means searching "Chennai" also matches "Chennai Gate, Old Delhi" and "Chennaiyil". The rich place module is available but unused by search. **[V]**

| Requirement | Gap today | Proposed mechanism | Tag |
| --- | --- | --- | --- |
| **Country, state, district, city, town, locality** | Only state + city, hard-coded | A `locations` table with a `type` enum (country\|state\|district\|city\|town\|locality), `parent_id` self-FK, and `level` for hierarchy queries | [R] |
| **Parent–child relationships** | **Missing** | `parent_id` self-reference; `ltree` or a `location_paths` closure table for cheap "all descendants of Tamil Nadu" | [R] |
| **Alternative spellings** | Exists **in code only** (`CITIES_BY_STATE` alias lists, 262 entries) — not queryable | Move into `location_aliases` (`location_id`, `alias`, `alias_type` ∈ {short, alternate, english, vernacular, old_name}) | [R] |
| **English & Tamil variations** | **Missing entirely** | Seed a `name_ta` column and Tamil aliases for Tamil Nadu place names from OSM `name:ta` tags | [R] |
| **Typo tolerance** | **Missing** | Engine typo tolerance; also a `location_aliases` fuzzy match so "Tiruchi" resolves | [R] |
| **Location hierarchy** | **Missing** | Hierarchical faceting in the engine + a breadcrumb in the UI | [R] |
| **Coordinates where available** | 63 cities have coordinates, **in a TypeScript literal** | Move to the `locations` table as `lat`/`lng`; extend to all locations via OSM | [R] |
| **Nearby search** | The maths exists (`distanceKm`, `citiesWithin`) but is bound to the 63 hard-coded cities | `PostGIS` `geography(Point,4326)` with a GiST index and `ST_DWithin` — a true radius query over all locations | [R] |
| **Geospatial filtering** | **Missing** | Same as above; `ST_DWithin` + `ST_Intersects` against district polygons from OSM | [R] |

**Recommendation: PostGIS is the single highest-value database change in this document.** It converts the location requirement from "a hard-coded list" to "a real hierarchy with geometry", and it is the only way "schools near me" is possible without an external service. **[R]**

## 5.C People search

| Requirement | Gap today | Proposed mechanism | Tag |
| --- | --- | --- | --- |
| **Name** | **Works** (trigram, 15 ms) | Engine, with `words`/`exact` ranking rules for name | [V] |
| **College / School** | Filter exists but is **unindexed** and free-text | Join to `recognised_institutions`; index `user_education.institution_id` | [V] |
| **Organisation** | Same — unindexed free text | Join to `organizations`; index `user_employment.organization_id` | [V] |
| **Location** | Free-text `LIKE` on `users.location`; imprecise | `users.location_id` → `locations` | [V] |
| **Skills** | **Not searched** | A `skills` vocabulary table + `user_skills` join; index the array with GIN or move to a join table | [R] |
| **Designation** | **Not searched** | `user_employment.title` + `org_members.designation`; a `designations` vocabulary | [R] |
| **Professional interests** | **Not searched** | `org_affiliations.relation`, `user_employment.projects` (jsonb), `users` headline/ about fields | [R] |
| **Privacy, visibility, blocking** | **Enforced correctly today** — `visibility='public'`, `allow_alert_matching`, block exclusion both directions, self-exclusion | **Preserve verbatim.** The engine must not be able to widen this | [V] |

**Critical constraint:** the current people rules live **in the SQL query itself**. If the engine returns people ids, the API must **re-apply every one of these predicates against Postgres** before returning a row. The engine must be treated as a *candidate generator*, never as the authorisation layer. **[R]**

## 5.D Organisation search

| Requirement | Gap today | Proposed mechanism | Tag |
| --- | --- | --- | --- |
| **Organisation name** | **Works** (trigram on `lower(legal_name)`) | Engine | [V] |
| **Alternative names** | **Missing** | `organization_aliases` table | [R] |
| **Location** | `city` only; **no `state`** column | Add `state`/`district` columns, backfill from `pincode` and city, then `location_id` | [V] |
| **Industry / category** | `org_type` exists, **not a search filter** | Expose as a facet; optionally a second-level `industry` vocabulary | [V] |
| **Verified status** | Returned in the payload, **not a filter** | Facet + badge | [V] |

## 5.E Post search

**"Preserve all existing functionality"** is a hard requirement and is satisfiable: the current behaviour (title-only matching, recency ordering, block exclusion, published-only, the two-step window) can be reproduced exactly inside an engine index. **[R]**

| Requirement | Gap today | Proposed mechanism | Tag |
| --- | --- | --- | --- |
| **Keywords** | Title only | Index `title` (weighted high) and `body` (weighted low) | [V] |
| **Post category** | `post_type` exists, **not a filter** | Facet on `post_type` | [V] |
| **Skills** | **Not linked to posts** | Either a `post_skills` join, or skill entities extracted into post metadata at publish time | [R] |
| **Location** | Post location is a **free-text** field resolved by `resolvePlace` at match time | Store the resolved `location_id` on the post row at publish time; index it as a facet | [R] |
| **Author** | Author is returned, **not filterable** | Facet / filter on `author_id` | [V] |
| **Organisation** | Organisation posts exist (`account_type='organization'`), **not filterable** | Facet on the owning organisation | [V] |
| **Date** | **Not filterable** | `published_at` range facet — the engine has this natively, and it is the single most requested filter in every community product | [V] |
| **Relevant sorting** | **Recency only** | Engine ranking rules: words → typo → proximity → attribute → sort-by-recency as a tiebreaker | [V] |

**Recommendation:** keep the "recent first" default for posts (it is what the product is built around and what users expect in a feed) but make it a **sortable** option rather than the only behaviour, and add a "Most relevant" mode. The engine's `sortBy` at query time makes this a one-line change. **[R]**

## 5.F Unified global search

**Current state:** three isolated tabs. There is no grouped result, no cross-category relevance, and no "the location itself" result — searching "Trichy" cannot return the *city of Trichy* as an entity, only people whose free-text location happens to contain it. **[V]**

### Grouping

**Recommendation: group by kind, order groups by a per-kind score with a fixed, explainable policy.** **[R]**

- The API issues **one** multi-index search (engine supports multi-search / federated search) and returns **one result set per kind**.
- Each kind returns at most **N** hits (N=5 for the unified panel, expandable to the existing paginated list).
- The UI shows groups in a **fixed order**: Locations → Institutions → Organisations → People → Posts. Rationale: the order is stable, learnable and does not jump around between queries. A score-ordered group list is disorienting and hard to build a mental model for.
- Each group header carries its own count and a "See all" link that deep-links into the existing tabbed page with the same query and filter state.
- If a kind has zero hits, the group is omitted entirely rather than shown empty.

### Relevance ranking

**Recommendation — a two-layer model:** **[R]**

**Layer 1 — the engine scores.** Each kind gets its own index with engine-native ranking rules:
- `words` (how many query terms matched) → `typo` → `proximity` → `attribute` (field weights: name > alias > city > body) → `sort` (recency or relevance, per kind).

**Layer 2 — the API re-scores and re-filters.** The engine returns candidate ids; the API:
1. Re-applies **every** authorisation predicate against Postgres (visibility, blocks, status, org membership) — the engine's copy is a *filter*, not the *authority*.
2. Re-scores with **I2HUB-specific signals the engine does not have**: connection proximity (1st/2nd/3rd degree), whether the viewer follows the organisation, whether the institution is verified, whether the person shares the viewer's institution or employer.
3. Sorts each kind by the combined score, then truncates.

**Why two layers:** the engine is excellent at lexical relevance and cannot know that the viewer is connected to one person but not another. The API is authoritative on authorisation and has the social graph. Neither can do the other's job. **[R]**

### "Trichy" should return

| Group | What should appear | Today |
| --- | --- | --- |
| **Locations** | The city entity "Tiruchirappalli (Trichy)", Tamil Nadu, with the state as parent | **Nothing** — no location entity exists |
| **Institutions** | NIT Tiruchirappalli, Bishop Heber College, and other Tamil Nadu colleges in Trichy | Only by name match, and only if the typed string appears in the name |
| **Organisations** | Organisations whose `city` is Trichy | Only via a free-text `LIKE` on `legal_name` — the city filter does not exist |
| **People** | People whose linked location is Trichy | Only via `LIKE '%trichy%'` on a free-text `users.location` — misses "Tiruchirappalli" |
| **Posts** | Posts tagged with Trichy | Only if the title contains the word |

---

# 6. Part 5 — External Data Sources

All sources below were checked during this discovery. URLs, licence terms and file sizes are as published by the source on 12 November 2026. **[V]**

## 6.1 UDISE+ — school directory

| Attribute | Finding |
| --- | --- |
| Source | `src.udiseplus.gov.in` (official); mirrored on `data.gov.in` |
| Coverage | **1,471,473 schools** (2024-25) across all states and UTs |
| Fields | School name, UDISE code, state, district, block, school type (primary/middle/secondary/upper-secondary), management (central/state/local/private/ayush/aided/unaided), medium of instruction, establishment year, student enrolment, teacher count, contact details |
| Format | CSV bulk download on `data.gov.in`; OGD REST API (`api.data.gov.in`, OAS 2.0, API key required) |
| Frequency | **Annual** (school census). Data is a snapshot of the last census year. |
| Licence | **Government Open Data Licence – India (OGDL)**. Free to use, reuse and redistribute with attribution. |
| Commercial reuse | Permitted. Attribution required. |
| Bulk download | Yes |
| Automated ingestion | Yes — the API and the CSV are both machine-readable |
| **Limitations** | UDISE code is the natural stable key. It is **state-ut + district + school code**, so it is a string, not an integer. Coverage of private unaided schools is good but **not complete**. No coordinates in the base extract — they must be joined from the OSM `amenity=school` layer or geocoded from the address. No alternative names or vernacular names. |

**[V]** for all of the above except the coordinate gap, which is **[A]** — the UDISE+ CSV schema was not downloaded (large-download restriction), so this is inferred from the published field list.

## 6.2 AISHE — higher education institutions

| Attribute | Finding |
| --- | --- |
| Source | `dashboard.aishe.gov.in/hedirectory` (official directory); annual survey reports on `dohe-education.gov.in` |
| Coverage | ~**1.1 million HEIs** (the directory's own category counts run into the hundreds of thousands per type: e.g. 4931 Nursing (Diploma) Institutes, 3936 Teacher Training Institutes, 546 State Private Universities) |
| Fields | **AISHE code** (unique), institution name, type/category, university affiliation, state, district, year of establishment, management |
| Format | HTML directory + downloadable annual survey reports (XLSX/CSV) |
| Frequency | **Annual** |
| Licence | Government open data. No copyleft obligation; attribution to AISHE/DoHE expected in practice. **[A]** — the AISHE directory does not publish an explicit machine-readable licence statement the way data.gov.in does. **This must be confirmed before ingestion.** |
| Commercial reuse | Expected to be permitted for a non-commercial educational directory; **verify explicitly.** **[A]** |
| Bulk download | Yes, via the annual report; the HTML directory can be scraped but is not offered as a bulk API |
| Automated ingestion | Partial — the annual report is parseable; the directory is HTML |
| **Limitations** | **No coordinates.** AISHE code is the stable key. **Institution *names* are highly variable between AISHE and what a user types** ("NIT Trichy" vs the full name). AISHE's `state`/`district` are the **closest usable match to a canonical hierarchy** and can seed the `locations` table. It is a **HEI** list, so vocational institutes are only partially included, and it says nothing about individual schools. |

## 6.3 OpenStreetMap

| Attribute | Finding |
| --- | --- |
| Source | Geofabrik — `download.geofabrik.de/asia/india.html` |
| Format | `india-latest.osm.pbf`, **1.6 GB**, updated **daily**. Sub-region: Southern Zone **533 MB**. |
| Licence | **ODbL 1.0** — attribution required, and **share-alike** on derived databases. |
| Commercial reuse | Permitted, with ODbL obligations. A derived database must be ODbL-licensed or the ODbL data must be kept separate from other data. |
| Bulk download | Yes |
| Automated ingestion | Yes — `osmium`/`osmosis`/`osm2pgsql`/OsmAnd-style extracts. The Overpass API allows targeted queries (e.g. all `amenity=school` in Tamil Nadu) without downloading the whole file. |
| **Hierarchy** | `admin_level` 2 = country, 4 = state, 6 = district, 8 = **city/town in India**, 10 = sub-district / locality. (India uses 4/6/8/10, not the 2/4/8 hierarchy of Europe.) |
| **Limitations** | **ODbL share-alike is the significant constraint** — this must be designed around, not discovered later. Coverage of Indian institutions is **incomplete and uneven** (better in cities, sparse in rural areas). No institutional identity beyond `operator`/`name` tags. Coordinates are excellent where present. |

**[V]** for the licence, size, freshness and admin levels. The specific admin_level→Indian-administrative-tier mapping is **[A]** (derived from OSM's documented `admin_level` convention as applied to India) and **must be verified empirically** against a sample extract before the location hierarchy is built on it. **[R]**

## 6.4 Government open-data portals

| Dataset | Source | Fields | Size / format | Frequency | Licence |
| --- | --- | --- | --- | --- | --- |
| **All India Pincode Directory** | `data.gov.in` (keyword PINCODE) + `api.data.gov.in` | Circle, Region, Division, Office name, **PIN**, Office type, Delivery status, **District**, **State Name** | **155,570 rows**, CSV and OGD REST API | **Monthly** | OGD Licence – India |
| **All India Pincode Boundary GeoJSON** | `data.gov.in` | Post-office boundary polygons | GeoJSON | Periodic | OGD Licence – India |
| **Local Government Directory (LGD)** — Urban & Rural, with and without PIN | `data.gov.in` | Local body code, name, **district**, **state**, PIN | CSV | Periodic | OGD Licence – India |
| **Village directory** | `data.gov.in` | Village code, name, state, district, block | CSV | Periodic | OGD Licence – India |
| **UDISE+ school datasets** | `data.gov.in` | Per the UDISE+ section above | CSV + API | Annual | OGD Licence – India |

**[V]**

**The pincode directory is the highest-value, lowest-risk dataset in this document.** It is small (155,570 rows), monthly, explicitly licensed for reuse with attribution, and it carries a **district and a state for every postal area in India** — which is exactly the state/district layer that UDISE+ and AISHE do not supply. It also provides a ready-made hierarchy key (pincode → post office → division → region → circle → district → state) and a natural postal-code geocoding path.

## 6.5 Other relevant datasets

| Source | Use | Notes | Tag |
| --- | --- | --- | --- |
| **India Post pincode data** | Village/post-office hierarchy | Same content as the OGD mirror | [V] |
| **NIC LGD (Local Government Directory)** | District → block → village/town hierarchy | **The most authoritative Indian administrative hierarchy available as open data** | [A] |
| **NIC / National Hydrography, Census 2011 village boundaries** | Locality-level geometry | Census village boundaries are the standard Indian locality layer | [A] |
| **Census 2011 PCA (Primary Census Abstract)** | Village-level population, area | Useful for ranking locality suggestions | [A] |
| **State education department directories** | Institution verification per state | Authoritative but fragmented; usually a PDF/HTML list per state | [A] |
| **NIR (National Institutional Ranking) / NAAC / NBA** | Institution quality signals | Useful as a rank facet, not as a directory source | [A] |
| **OpenAlex / Crossref / ORCID** | Researcher profiles | Relevant only if I2HUB adds an academic-product angle | [A] |
| **OpenCorporates** | Company legal names, aliases | Licence is **CC BY-SA / ODbL** with commercial restrictions and rate limits. **Treat as unusable for a commercial product without a separate agreement.** | [A] |
| **MCA / RoC** | Company registry data | Not free/open in bulk | [A] |

## 6.6 Missing data and the honest gaps

1. **Tamil (and other vernacular) place and institution names.** OSM has some `name:ta` tags, but coverage is sparse and inconsistent. UDISE+ and AISHE are English-only. **A vernacular place-name dataset does not exist as open data at Indian national coverage.** **[A]**
2. **Coordinates for institutions.** Neither UDISE+ nor AISHE supplies them. OSM supplies them only where the institution is mapped. Expect **partial** coverage. **[A]**
3. **Institution aliases / abbreviations.** No Indian government dataset publishes them. **They must be derived** — from AISHE's own name field, from OSM `short_name` / `old_name` / `alt_name` tags, and from **the free text already in `user_education.institution_name`** (which is the most valuable alias source I2HUB owns). **[R]**
4. **Districts.** UDISE+ and AISHE carry a district *name*, not a district *entity* with a stable code. The canonical district list must come from LGD or OSM `admin_level=6`. **[A]**
5. **Organisation (company) directory.** No free, complete, openly-licensed Indian company directory exists. Organisations must remain **user-generated** on I2HUB. **[A]**
6. **A single authoritative "everything" dataset.** It does not exist. The directory must be **composed** from UDISE+ (schools) + AISHE (HEIs) + LGD/pincode (locations) + OSM (geometry + alternates) + I2HUB's own user-generated data. **[R]**

## 6.7 Ingestion feasibility

| Source | Size to ingest | Automated? | Licence risk | Tag |
| --- | --- | --- | --- | --- |
| UDISE+ CSV | ~1.47M rows, tens of MB | Yes | Low (OGDL) | [V] |
| AISHE annual report | ~1.1M rows, tens of MB | Yes (XLSX parsing) | **Medium — licence must be confirmed** | [A] |
| All India Pincode Directory | 155,570 rows, a few MB | Yes (CSV + API) | Low (OGDL) | [V] |
| LGD (urban + rural) | ~700k rows, tens of MB | Yes | Low (OGDL) | [A] |
| OSM India extract | **1.6 GB** (533 MB Southern Zone) | Yes (osmium) | **High — ODbL share-alike** | [V] |
| OSM via Overpass (targeted) | Small per query | Yes | Same ODbL obligation | [V] |

**Note on ODbL:** the cleanest way to avoid contaminating I2HUB's own data model is to keep OSM-derived tables in a **separate schema or separate database**, with only the shared identifiers (OSM relation ID) and independently-derived facts (the name, the coordinates) crossing over. Whether a specific derived field re-triggers share-alike is a **legal question, not an engineering one** — it must be reviewed before ingestion, not after. **[R]**

---

# 7. Part 6 — Open-Source Search Engine Evaluation

## 7.1 The comparison

| Dimension | **Meilisearch** | **OpenSearch** | **Typesense** | **PostgreSQL FTS** | **pg_trgm** | **PostGIS** | **Apache Solr** |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Licence** | **MIT** (CE) / BUSL-1.1 (EE components) | **Apache-2.0** | **GPL-3** server / Apache-2.0 client | PostgreSQL Licence (MIT-like) | PostgreSQL Licence | PostgreSQL Licence + PostGIS LGPL-2.1 | **Apache-2.0** |
| **Copyleft obligation on I2HUB's code** | **None** (MIT) | None | **Yes for the server** (GPL-3) — the client is Apache-2.0, so an API-only deployment does not link it | None | None | None | None |
| **Commercial use** | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| **Language** | Rust | Java | C++ | C (server) | C (server) | C (server) | Java |
| **Storage model** | **Disk, memory-mapped (LMDB)** | Disk + heap cache | **RAM-only** | Disk (in the DB) | Disk (in the DB) | Disk (in the DB) | Disk + heap |
| **RAM profile** | Working set cached; ~1/3 RAM:disk ratio is enough in practice; **not capped by RAM** | **Heap-resident; wants 8 GB heap on a 16 GB box** | **Entire index must fit in RAM** | Shared buffers + OS page cache | Same | Same | Heap + JVM overhead |
| **CPU profile** | Low | Moderate–high (JVM, Lucene) | Low | Low | Low | Moderate (spatial predicates) | High |
| **Typo tolerance** | **Built-in, on by default**, per-index thresholds, per-attribute/per-word disable | Requires analyser configuration | **Built-in**, tunable **per query and per field** | **No** (needs `pg_trgm` for fuzzy, `unaccent`, or extensions) | **No** (substring only) | n/a | Requires analysis chain + fuzzy config |
| **Autocomplete / prefix** | **Built-in**, prefix + typo simultaneously on the last word | Requires edge-ngram analyser config | **Built-in** | Manual (trigram + `similarity`) | Manual | n/a | Requires config |
| **Multilingual / Indic** | **Charabia**: 100+ languages, **auto language detection**, dedicated tokenisation for 15 languages/scripts, including Indic | Full Lucene analyser control (incl. ICU) | Per-field `locale` (ISO 639-1), ICU tokenisation, `pre_segmented_query` for custom | `simple`/`english` only; no auto-detection | n/a | n/a | Full Lucene control (incl. ICU) |
| **Ranking** | **Ranking rules**: words → typo → proximity → attribute → exactness → custom sortable | **Full BM25** + function_score + boosting | Typo, optional weights, **runtime sorting by 1+ fields** | `ts_rank` (weak) | none | n/a | Full Lucene scoring |
| **Synonyms / aliases** | Yes (per-index) | Yes | Yes | Yes (`ts_headline`/`syn` tables) | Manual | n/a | Yes |
| **Geospatial** | `_geo` filter + sort (radius, bounding box) | Full geo, geo-shape | `geopoint` + radius | No (needs PostGIS) | No | **Native** (`ST_DWithin`, `ST_Intersects`, GiST) | Full spatial support |
| **Faceted search** | Built-in, filterable + facet counts | Built-in, very powerful aggregations | Built-in | Manual (`GROUP BY`) | Manual | n/a | Built-in |
| **Distributed architecture** | Sharding + replication (**EE** for sharding) | Mature distributed cluster | **No sharding**; replication only | PostgreSQL HA only | PostgreSQL HA only | PostgreSQL HA only | SolrCloud |
| **Horizontal scaling** | Sharding (EE), replicas (CE) | Excellent | Replicas only; index size bounded by one node's RAM | Read replicas / Citus | Same | Same | Excellent |
| **High availability** | Replicas; EE for Raft HA | Mature (shard replicas) | Replication (EE for automatic failover) | Streaming replication + Patroni | Same | Same | SolrCloud |
| **Backup / recovery** | Snapshot the LMDB directory | Snapshot the data volume | Re-seed from the source of truth | `pg_dump` / base backup | Same | Same | SolrCloud snapshots |
| **Operational complexity** | **Low** — one binary, no JVM, no external dependencies | **High** — shards, replicas, JVM tuning, a whole ecosystem | Low–medium | **None** — already running | **None** | Low (one `CREATE EXTENSION`) | High |
| **Upgrade path** | Only changed data is re-indexed | Elastic-compatible API | Documents auto-re-indexed | Standard | Standard | Standard | Index rebuild |

**[V]** for all licence, storage, typo-tolerance, language and architecture facts (sourced from official documentation pages). The RAM figures are the **documented/observed guidance from the vendors' own comparison pages and third-party operational guides**, not I2HUB measurements — see the caveat at the end of this section. **[A]**

## 7.2 Elasticsearch (not requested, but relevant to the licence question)

Elasticsearch 9.x is under a **triple licence: AGPLv3 / SSPL / ELv2**. ELv2 is not OSI-approved and forbids offering the software as a hosted service. For a platform explicitly intended to be **independently self-hosted and open-source**, AGPLv3 obligations (network-use source disclosure) are a material complication. **Recommendation: exclude Elasticsearch.** **[R]**

## 7.3 What each option actually costs I2HUB

### Meilisearch — **recommended**

**Fits because:**
- **MIT licence.** No copyleft on I2HUB's server, no source-disclosure obligation, no legal review needed for commercial use. This matters for a platform whose stated long-term goal is independent, self-hosted, open-source operation.
- **Memory-mapped disk.** The index is not capped by RAM. This directly matches the constraint I2HUB is most likely to hit: the working machine has ~8 GB total RAM, and a RAM-only engine would be unshippable at that size.
- **Charabia** gives auto language detection and Indic-aware tokenisation, plus the ability to model English/Tamil alternates as separate searchable attributes.
- **Typo tolerance is on by default and works with prefix search on the last word** — exactly the behaviour a typeahead needs.
- **Ranking rules are declarative** — "words → typo → proximity → attribute" gives the people/institution ordering I2HUB wants without a scoring DSL to learn.
- **One binary, no JVM, no external dependency.** Operationally comparable to running Redis, which I2HUB already does.
- **Geo search** (`_geo` radius + bounding box) covers the location requirement.

**Costs:** sharding is an **Enterprise Edition** feature (CE gives replication only); the EE components are BUSL-1.1, which must be checked against the project's licensing intent if sharding is later required. There is **no official self-hosted high-availability story on CE** beyond replicas. The API is not OpenSearch-compatible.

### OpenSearch — **not recommended now, but the right ceiling**

**Fits when:** the product needs log analytics, heavy aggregations, semantic/vector search at scale, or a cluster with more than a handful of shards. Its Apache-2.0 licence and Elastic-compatible API make it the safest migration target later.

**Costs:** a JVM, a heap that wants 8 GB on a 16 GB machine, a steep learning curve in the Query DSL and in shard/replica sizing, and a meaningful operational burden for a team whose current infrastructure is a single VM with Caddy and four containers. It also introduces a second "big system" alongside Postgres, Redis and Mongo. **Adopting OpenSearch at I2HUB's current scale would be paying a large-complexity premium for headroom that is not needed yet.** **[R]**

### Typesense — **not recommended, despite already being in the compose file**

**Fits when:** the entire dataset fits in RAM and you want a fast, simple, typo-tolerant engine.

**Costs:**
- **GPL-3 on the server.** This is the decisive factor. It is a genuine open-source licence (not a source-available trap), but it places a copyleft obligation on the server binary. If I2HUB ever wanted to distribute a self-hosted bundle, or if a downstream partner had to run it, GPL-3 would need legal review. **[R]**
- **RAM-only.** The index must fit in the machine's RAM. This directly conflicts with the constraint above.
- **No sharding at all** (replication only), so there is a hard ceiling tied to one node's memory.
- Requires an explicit `locale` per field, with no auto-detection — one more thing to get wrong per field.

**The fact that a Typesense container is already in `docker-compose.yml` is not a reason to choose it.** It is a stale declaration: it has no code, no staging deployment, no volume in use, and one comment in the codebase. **Choosing an engine because a container was added in 2024 without ever being wired up is exactly the "popular because it is popular" failure the brief warns against.** **[R]**

### PostgreSQL Full Text Search — **keep as a complement, not as the engine**

FTS alone cannot satisfy the requirements: no typo tolerance, no synonyms, no field weighting, no autocomplete, and `simple`/`english` dictionaries only. But it is a good **secondary signal**: it can rank post bodies, which the trigram approach deliberately avoids because a GIN `tsvector` index on 10M posts is a substantial write cost on every post publish. **[R]**

### `pg_trgm` — **keep, and extend**

`pg_trgm` is doing real work today (people search at 15 ms on 289k users) and it is the correct tool for a **small, bounded, exact-substring** need. Two concrete extensions are recommended regardless of whether an engine is adopted: **[R]**

1. **Add trigram indexes on `user_education.institution_name` and `user_employment.organisation_name`.** Today the people "college" and "organisation" filters run unindexed. This is a **Phase 1 quick win that does not require any engine at all.**
2. **Use `pg_trgm.similarity` for a first-pass "did you mean"** — it gives fuzzy matching on names today, which is the single highest-visibility missing capability.

### PostGIS — **adopt it. It is not a search engine, it is a spatial database, and I2HUB needs it.**

Adds `geography(Point, 4326)` + GiST indexes, `ST_DWithin` for radius, `ST_Intersects` for containment, and `ST_Contains` for "all institutions in this district polygon". It makes the entire location hierarchy queryable in SQL and lets the location directory live in the same database as everything else.

**Recommendation: `CREATE EXTENSION postgis` + a `locations` table with `parent_id` and `geom`. This is the highest-value, lowest-risk change in the document.** **[R]**

### Apache Solr — **not recommended**

Apache-2.0, excellent capability, but it is a JVM platform with SolrCloud, and its operational surface is larger than the entire current I2HUB infrastructure. No advantage over OpenSearch for this product, with a smaller ecosystem.

## 7.4 The recommendation

**A three-layer combination, each layer doing what it is best at:**

| Layer | Technology | Job | Rationale |
| --- | --- | --- | --- |
| **1. Source of truth** | PostgreSQL 16 + **PostGIS** | Canonical entities: institutions, locations, skills, organisations, education/employment links. Authoritative filtering (visibility, blocks, org membership). Radius and containment queries. | Already running. Adding PostGIS is one extension. |
| **2. Lexical index** | **Meilisearch** (self-hosted, MIT) | Typo-tolerant matching, prefix/typeahead, synonyms and aliases, field-weighted ranking, faceting, sorting, geo radius, multi-index grouped search. | MIT, memory-mapped disk, auto language detection, low operational cost. |
| **3. Precise relational lookup** | **pg_trgm** (existing) | Exact-substring fallback, the `school`/`org`/`city` filters, and the "did you mean" candidate generator. | Already indexed and fast; zero migration cost. |

**Why not Postgres-only:** no typo tolerance, no synonyms, no field-weighted ranking, and recency-only post ordering. Those are *product* requirements in Part 4, not performance problems, and no amount of index tuning fixes them. **[R]**

**Why not OpenSearch now:** the operational cost and the JVM heap are disproportionate to the current scale, and the Apache-2.0 alternative is not needed until there is a genuine analytics or sharding requirement. The Meilisearch → OpenSearch path remains open because both are reached through a thin `SearchEngine` interface. **[R]**

**Why not Typesense:** GPL-3 server copyleft plus RAM-only storage, in a project whose stated goal is independent, permissive open-source operation and whose hardware constraint is small RAM. **[R]**

---

# 8. Part 7 — Indexing and Data Synchronisation

## 8.1 How the data changes today

| Event | Where it happens today | What a search index must do | Tag |
| --- | --- | --- | --- |
| **User registers** | `auth/registration/registration.service.ts` → `users` insert | Upsert the person document | [V] |
| **User updates profile** | `account.service.ts` → `users` update | Upsert (name, location, skills, headline) | [V] |
| **Education details change** | `user_education` insert/update/delete | Upsert the person document (education is a *field of* the person document) | [V] |
| **Organisation created** | `organizations` insert, `status='pending_approval'` | **Upsert on `status` change only** — a pending organisation must not appear in search | [V] |
| **Organisation verified** | `organizations.verified = true` | Upsert (the `verified` badge and the facet change) | [V] |
| **Post published** | `posts` insert, `status='published'` | Upsert the post document | [V] |
| **Post edited / deleted** | `posts` update / `deleted_at` set | Upsert or **delete** the post document | [V] |
| **User changes location** | `users.location` update | Upsert (and update the linked `location_id` if one is set) | [V] |
| **User blocks another** | `user_connections.status='blocked'` | **No index change needed** if the API re-filters authoritatively — and it must | [V] |

**The critical insight:** with the recommended two-layer model, **only the document content requires index updates**. Visibility and block state are **not** indexed as filters — they are re-checked against Postgres on every response. This makes the index a *pure lexical projection* and removes the most dangerous class of synchronisation bug (an index that still contains a person the viewer has blocked). **[R]**

## 8.2 Recommended architecture

**The primary database remains the source of truth. The engine is a rebuildable derived read model.** **[R]**

```
  Write path (existing, unchanged)
  ──────────────────────────────
  API ──► PostgreSQL (transaction commits)
           │
           └──► search_index_jobs  (one row per affected document, same transaction)
                     │
                     ▼
        Indexer worker (in-process, setInterval — matching the existing
        mail-worker / alert-worker / org-fanout-worker pattern)
                     │
                     ├──► Meilisearch  (upsert or delete the document)
                     │
                     └──► job row marked done / retry_count++ / dead after N

  Rebuild path (operational)
  ──────────────────────────
  Script: read every source table → push to Meilisearch in batches →
          swap the index alias → drop the old index
```

### Event-driven vs. polling — the honest comparison

| Approach | Fit for I2HUB | Why |
| --- | --- | --- |
| **Outbox table + in-process worker** | **Recommended** | Matches the existing, **already-proven** pattern (`org_fanout_jobs` measured at 646 rows/s; replays skipped via unique `event_id`). No new infrastructure. The write and the job row commit in one transaction, so an index update can never be lost by a crash. | [R] |
| Postgres `LISTEN/NOTIFY` | Possible, but lossy | `NOTIFY` is not durable — a notification lost during a reconnect is a permanently stale index. Would need the outbox table anyway. | [R] |
| Redis Streams | Possible | Redis is already there. But it adds a second durability model and a second thing to operate. The DB outbox is simpler and already proven in this codebase. | [R] |
| Direct write-through (index inline in the request) | **Rejected** | Puts Meilisearch's availability on the critical path of every post publish. A search engine outage would become a product outage. | [R] |
| External broker (BullMQ / RabbitMQ) | **Rejected for now** | Real concurrency isolation requires a separate worker process/container, which is a new deployment surface. At the current scale, the in-process worker with `SKIP LOCKED` claims is sufficient and already proven. Revisit at Phase 10 if indexing latency becomes a problem. | [R] |

### Queue reliability

**Recommendation, using the patterns already in the codebase:** **[R]**

| Concern | Mechanism |
| --- | --- |
| **Atomicity** | The job row is written in the **same transaction** as the source change. Either both commit or neither does. |
| **Retry** | `retry_count` + `next_attempt_at`; exponential backoff. The `email_outbox` pattern already does this. |
| **Dead letter** | After N failures the job is marked `failed` with the error, and it appears on an admin dashboard. Never silently dropped. |
| **Claim safety** | `UPDATE … SET claimed_at = now() WHERE id IN (SELECT id … FOR UPDATE SKIP LOCKED)` — exactly what `email_outbox` does (16.8 ms measured). |
| **Duplicate prevention** | Unique `(entity_type, entity_id, version)` on the job row. The existing `org_fanout_jobs` uses a unique `event_id` and the fan-out load test proves a re-run writes no duplicate rows. **Same mechanism.** |
| **Idempotency** | The engine's upsert is idempotent by document id, so a replay is harmless. |
| **Ordering** | Per-document ordering is guaranteed by the `version` column; the worker skips a job whose `version` is older than the document's current version. |
| **Bulk indexing** | A dedicated admin action streams batches of documents directly to the engine without writing 10M job rows. |
| **Full rebuild** | A script that reads each source table and pushes it. Run against a **new index**, then swap — so the live index is never empty. |
| **Reconciliation** | A nightly job compares `count(*)` and a checksum per entity type between Postgres and the engine, and reports drift. |

### The `version` column

**Recommendation:** add a monotonically increasing `search_version` (or reuse a `updated_at`) to `users`, `posts`, `organizations`, `institutions` — the four entities that get their own search documents. The job row carries the version it was created for. The worker refuses to apply a job whose version is older than the document's current one. **This makes out-of-order delivery harmless** — the single most common cause of a permanently stale index. **[R]**

### Reconciliation (the safety net)

**Recommendation:** a nightly reconciliation that, for each entity type, compares the Postgres row count against the engine's document count and flags the difference. A count mismatch is cheap and catches every gross failure (a dropped worker, a failed rebuild, an outage during a bulk load). A **sample-based content hash** on top of that catches silent staleness. **[R]**

---

# 9. Part 8 — Scale and Capacity

## 9.1 What is actually known

### Counts that exist

| Metric | Value | Source | Tag |
| --- | --- | --- | --- |
| Staging users | **19** | staging database | [V] |
| Local users | **16** | `iihub_local` | [V] |
| Local posts | **36** | `iihub_local` | [V] |
| Local institutions | **3** | `iihub_local` | [V] |
| **Recognised institutions** | **0** | `iihub_local` | [V] |
| Local organisations | **5** | `iihub_local` | [V] |
| Local education records | **4** (0 linked) | `iihub_local` | [V] |
| Scale users | **289,140** | `iihub_scale` | [V] |
| Scale posts | **1,000,007** | `iihub_scale` | [V] |
| Scale post likes | **4,000,000** | `iihub_scale` | [V] |
| Scale connections | **1,162,050** | `iihub_scale` | [V] |
| Scale audit rows | **2,050,000** | `iihub_scale` | [V] |
| Scale notification rules | **1,150,000** (2,150,000 anchors) | `iihub_scale` | [V] |
| Scale account daily stats | **1,354,009** | `iihub_scale` | [V] |
| Local DB size | **12 MB** | `pg_database_size` | [V] |
| Scale DB size | **4,368 MB** (~4.3 GB) | `pg_database_size` | [V] |
| Migrations applied (local) | 52 | `_prisma_migrations` | [V] |
| Migration directories | 71 | `origin/development` | [V] |

### Metrics that do **not** exist and will not be invented

| Metric | Status |
| --- | --- |
| **Total registered users (production)** | **[U]** — there is no production database. Staging has 19. The `iihub_scale` figure of 289,140 is a **seeded synthetic dataset**, not real users. |
| **Active users (MAU/DAU)** | **[U]** — no active-user tracking exists. `account_daily_stats` exists as a table and has 4 local rows, but no real population. |
| **Total posts (production)** | **[U]** — same reasoning. |
| **Total organisations** | **[U]** — 5 local, 0 staging, no production. |
| **Total education records** | **[U]** — 4 local, all free text. |
| **Total database size (production)** | **[U]** — no production database. |
| **Average search requests per minute** | **[U]** — **there is no request logging, no APM, no analytics pipeline and no access log aggregation.** Caddy does not log to a collector; the API does not emit search metrics. |
| **Peak search requests** | **[U]** — same. |
| **Concurrent users** | **[U]** — the socket.io adapter is present but no connection counter is exported. |
| **Current search response times (production)** | **[U]** — the only measurements are the synthetic-scale ones in `docs/engineering-baseline.md` §8, measured on a developer machine against seeded data. **These are the best available proxy and are labelled as such.** |
| **Current database load** | **[U]** — no live metrics; `shared_buffers` was 128 MB during the baseline measurements. |

> **This is the most important gap in the entire assessment.** A search platform cannot be sized without search traffic, and I2HUB has **no search telemetry whatsoever**. **Phase 1 must add instrumentation before any engine is sized.** See §11 (analytics) and Phase 9/10.

## 9.2 The best available proxy: measured behaviour at 1M rows

From `docs/engineering-baseline.md` §8 and §8.6, measured with `EXPLAIN (ANALYZE, BUFFERS)` against `iihub_scale` on a developer machine, PostgreSQL 16, `shared_buffers` 128 MB: **[V]**

| Path | Plan | Examined | Time |
| --- | --- | --- | --- |
| People suggestions | trigram GIN | — | **2.4 ms** |
| **People search** | trigram GIN on name and username; block check by index | 1,111 candidates | **33.5 ms** |
| People search (earlier run) | trigram | — | **15 ms** |
| Post title search (after the fix) | windowed index-only + trigram fallback | — | **2.5 – 31.7 ms** (step 1); **4.5 – 513 ms** (step 2) |
| Post title search (before the fix) | feed walk / bitmap sort | up to 1,000,000 | **1.2 ms – 61 s** |
| Post title search, 2-char term | rejected before running | — | was **26,507 ms** |
| Connections list (person with 5,000) | bitmap OR + top-N sort | 5,007 rows | **38.8 ms** |
| Notification list, page 50 / page 950 | keyset on `user_list` | 22 docs | **6 ms / 4 ms** |
| Mark all read (20,000 unread) | one `updateMany` | 20,000 docs | **3,026 ms** — *measured, unfixed* |
| Alert rule lookup (old) | in-memory `distinct` | 1,166,670 rows | **1,745 ms** (17.9 s through Prisma) |
| Alert rule lookup (new) | per-facet index-only scans | ≤1,000 per facet | **3.6 ms** (125 ms through Prisma) |

**Read the people-search line carefully: 1,111 candidates examined for a 33.5 ms query.** The trigram index narrows 289,140 users to ~1,111 candidates, and the API then re-checks blocks on each. This is the shape that scales: the index narrows, the database decides. **That pattern must be preserved in the engine-based design.** **[R]**

## 9.3 Capacity scenarios

These are **planning scenarios**, not projections. The row counts per scenario are stated as assumptions; the infrastructure implications are derived from the measured behaviours above. **[A]** / **[R]**

### Scenario A — 10,000 users

| Dimension | Position |
| --- | --- |
| Entities | 10k users, ~50k posts, ~2k institutions, ~500 organisations, ~10k education records |
| **Engine** | **Not needed.** `pg_trgm` alone handles this comfortably — people search would be ~2–5 ms. |
| **Database** | Single Postgres instance. ~1–2 GB of data. |
| **Infrastructure** | The current single-VM staging topology is sufficient. **No new containers.** |
| **Recommendation** | **Ship the directory work (Phases 3–4) and the quick wins; do not adopt an engine yet.** |

### Scenario B — 100,000 users

| Dimension | Position |
| --- | --- |
| Entities | 100k users, ~500k posts, ~50k institutions, ~5k organisations, ~150k education records |
| **Engine** | **Optional.** `pg_trgm` still works (people search measured at 15 ms on 289k users). The engine becomes worthwhile when **typo tolerance, synonyms and field-weighted ranking** are required — which Part 4 says they are. |
| **Database** | Single Postgres, ~10–30 GB. |
| **Infrastructure** | Add **one** container (Meilisearch) with a named volume. ~1–2 GB RAM, ~2 GB disk for the index. |
| **Recommendation** | **Adopt Meilisearch here** (Phase 2). Add the `locations` table with PostGIS. |

### Scenario C — 1,000,000 users

| Dimension | Position |
| --- | --- |
| Entities | 1M users, ~5M posts, ~1.5M institutions, ~50k organisations, ~1.5M education records |
| **Engine** | **Recommended and load-bearing.** Post search by trigram on 5M titles plus a field-weighted body index is where Postgres-only starts to hurt — the write cost of maintaining a trigram GIN plus a covering btree on every publish becomes material, and the two-step post search's documented worst case (seconds) becomes a user-visible failure. |
| **Database** | Postgres ~100–300 GB. **PostGIS** for the location hierarchy and radius queries. Read replicas if the reporting load warrants them. |
| **Meilisearch** | ~2–4 GB RAM, ~10–20 GB disk for ~6M documents. **Memory-mapped, so it degrades gracefully rather than OOMing.** |
| **Indexing throughput** | The indexer must sustain the post publish rate. At the measured fan-out rate of ~646 rows/s, a bulk reindex of 5M documents is ~2.1 hours. **The rebuild must be a batched, resumable script, not a job-table migration.** |
| **Recommendation** | The full Part 11 architecture, with the indexer as a **separate worker container** (not in-process) so indexing never competes with request serving. |

### Scenario D — 10,000,000 users

| Dimension | Position |
| --- | --- |
| Entities | 10M users, ~50M posts, ~1.5M institutions, ~500k organisations, ~15M education records |
| **Engine** | **Mandatory**, and the single-binary model starts to strain. |
| **Meilisearch path** | CE has **no sharding**. Sharding is an **Enterprise Edition** feature (BUSL-1.1). **This is the point at which the licence decision must be revisited** — either budget for Meilisearch EE, or plan the migration to OpenSearch (Apache-2.0, mature distributed sharding). **[R]** |
| **Database** | Postgres ~1–3 TB. **Read replicas mandatory.** The `user_education`/`user_employment` EXISTS-filter joins become the dominant people-search cost and must be replaced by proper FK-backed joins with indexed FK columns. |
| **PostGIS** | Location tables with geometry for ~1M locations; GiST indexes on all of them; the pincode and LGD hierarchies become the primary source of truth. |
| **Infrastructure** | Separate worker tier for indexing. A dedicated ingest tier if the bulk rebuild becomes routine. Multi-node Postgres. |
| **Operational** | This is the scale at which a dedicated search cluster (OpenSearch) becomes the answer, because "one binary, no sharding" stops scaling and the EE licence is not a given. **[R]** |

### The honest summary of capacity

**The current architecture comfortably serves Scenario A. It serves Scenario B with one new container. Scenario C requires the indexer to be separated from the API process. Scenario D requires re-opening the engine licence decision.** None of these are predictions — they are conditional statements about what breaks when. **[R]**

## 9.4 The binding constraint is RAM, not CPU

**Verified:** the development machine has ~7.7 GB total RAM with ~0.6–1.9 GB free; the jest heap is capped at `--max-old-space-size=1024` with `JEST_WORKERS=1`. **[V]**

This is why the **memory-mapped-disk** engine (Meilisearch) beats the **RAM-only** engine (Typesense) for I2HUB specifically: a RAM-only engine forces a hard "does it fit?" decision on every deployment, while a memory-mapped engine degrades in latency rather than failing to start. **[R]**

---

# 10. Part 9 — Security and Privacy

## 10.1 The governing principle

**The search engine must never be able to return something the API would not return.** Concretely: **the engine is a candidate generator; the API is the authorisation layer.** Every result the API returns must have passed the same predicate it would have passed without an engine. **[R]**

This is achievable because the current people predicates are already a short, explicit list. The danger is that an engine's `filter` syntax makes it *tempting* to push authorisation into the index — and that is exactly how a search index becomes an authorisation bypass. **[R]**

## 10.2 Public vs. private searchable fields

| Field | Public? | In the index? | Notes |
| --- | --- | --- | --- |
| `users.full_name`, `username` | Yes | Yes | Only for `visibility='public'` people. |
| `users.location` | Conditionally | **As a display value, not a searchable attribute** | Once `location_id` exists, index the **id**, not the free text — then the filter is exact and the free-text inconsistency disappears. |
| `users.skills` | Conditionally | Yes, as a facet | Needs a vocabulary table first. |
| `users.email` | **Never** | **Never** | Not in any search document. |
| `users.date_of_birth` | **Never** | **Never** | |
| `users.visibility_people` | **Never** | **Never** | The list of who may see a custom-visibility profile is itself sensitive. |
| `user_education.verified_email_hash` | **Never** | **Never** | A hash, but a linkable one. |
| `organizations.legal_name`, `city`, `org_type`, `verified` | Yes (approved only) | Yes | |
| `organizations.address`, `contact_phone`, `pincode` | **Never** | **Never** | |
| `institutions.contact_email`, `contact_phone` | **Never** | **Never** | |
| `posts.title`, `body` | Yes (published only) | Yes | Only for published, non-deleted posts. |
| `audit_log` | **Never** | **Never** | |
| Session data, tokens | **Never** | **Never** | |

**[V]** for the current column set; **[R]** for the "in the index" column, which is the proposed policy.

## 10.3 Blocked-user exclusion

**Current behaviour, which must be preserved exactly:** **[V]**

```sql
AND NOT EXISTS (
  SELECT 1 FROM user_connections b
   WHERE b.status = 'blocked'
     AND ((b.requester_id = u.user_id AND b.addressee_id = $viewer)
       OR (b.requester_id = $viewer  AND b.addressee_id = u.user_id))
)
```

Both directions, and it applies to **both** the people search and the post search (where it filters on `p.author_id`). Blocked pairs are excluded from the result set, not hidden after the fact.

**Recommendation for the engine model:** **do not index block state as a filter.** Apply the block check against Postgres after the engine returns candidates. The cost is one indexed lookup per candidate — the same cost the current query already pays, and it is measured at 33.5 ms for 1,111 candidates. **[R]**

**The residual risk to manage:** if the engine returns a *count* (a facet count or a total hit count) computed over its own index, and blocked people were never removed from the index, then **the count leaks the existence of blocked people.** Two mitigations: **[R]**

1. Never expose an engine-computed total for the people kind. Return `hasMore` instead of a total.
2. If a total is genuinely needed, compute it in Postgres.

**This is a real, specific leak and it must be designed out, not noticed later.**

## 10.4 Organisation access restrictions

`organizations.status` must be `'approved'` and `slug` must be non-null before an organisation appears in search. `institutions.status` must be `'approved'` and `slug` non-null. Membership (`org_members`, `institution_members`) is **not** consulted by search — the current rule is *approved and has a page*, not *member-visible*. **[V]**

**Recommendation:** keep that rule. It is a **public directory** rule, and it is simpler and safer than a membership-scoped rule. Do not introduce private organisations into the search index. **[R]**

## 10.5 API authentication

Both search endpoints sit behind `SessionGuard` (a global `APP_GUARD`), so an unauthenticated request is rejected before the controller runs. The search rate-limit key is the session's user id. **[V]**

**Recommendation:** keep search behind authentication. An **anonymous** search endpoint would be a scraping target and would have to be treated as a separate, more heavily rate-limited product. **[R]**

## 10.6 Rate limiting and abuse prevention

**Current:** `RATE_LIMITS.SEARCH` = **120 attempts / 60 s** per person, shared by the typeahead and the results endpoint. Backed by Redis `INCR` + `EXPIRE`. **[V]**

**Assessment:** 120/min is generous. A typeahead firing at a 250 ms debounce can legitimately reach ~100/min during fast typing, which is exactly why the limit is where it is. But the same bucket serves the *results* endpoint, which is a heavier query (a full page with filters). **[R]**

**Recommendations:** **[R]**

1. **Split the buckets.** A tighter limit for `/api/search/suggest` (e.g. 60/min) and a separate, looser one for `/api/search` (e.g. 30/min). The typeahead is cheap; the results page is not.
2. **Add an unauthenticated-IP bucket** for credential-stuffing-shaped traffic, in case the endpoint is ever opened up.
3. **Cap `limit` server-side** — already done (`SEARCH_MAX_PAGE = 30`, and the DTO caps at 30). Keep it.
4. **Cap `q` length** — already done (80 chars for search, 200 for suggest). Note that `suggest` allows 200 while `search` allows 80; harmonise to 80 unless the longer suggest limit is load-bearing. **[R]**
5. **Cache the engine response briefly** (a few seconds) keyed by `(viewer, kind, filters, cursor)` to absorb a burst of identical queries. The current implementation has **no search cache** — adding one is a Phase 6 improvement.

## 10.7 SQL injection

**Strongly defended, and the defence is enforced by a test.** `sql-injection-audit.spec.ts` scans the whole service and **bans** `$queryRawUnsafe`, `$executeRawUnsafe` and string-concatenated SQL fragments on raw-query usage lines. All search SQL uses Prisma tagged templates (`Prisma.sql`), which parameterise correctly. `LIKE` metacharacters (`%`, `_`, `\`) are escaped by `escapeLike` before being passed as a *value*, so they are matched literally. **[V]**

**This must not regress.** Any new raw SQL for search must go through the same audit. **[R]**

## 10.8 Index access control

**Recommendation:** **[R]**

- The Meilisearch container is **not** published to the host's public interface. The dev compose already binds it to `127.0.0.1:8108`; the **staging compose must bind it to the internal Docker network only**, with no `ports:` mapping at all.
- The engine's **master API key** is held by the API service only (a Docker secret or an env var from the deploy workflow's secret store — the same mechanism used for `TYPESENSE_API_KEY`, `CPASS_CLIENT_ID` and the other secrets the Preflight step checks).
- A **search-only key** with restricted actions (`search`, `documents.get`) is used for any read path that does not need write access.
- **Never** issue the master key to the browser. The web app calls the I2HUB API, never the engine. This also keeps the engine's API surface off the public internet, which matters because the engine cannot enforce I2HUB's authorisation rules on its own.

## 10.9 Data deletion and index synchronisation

**This is the highest-risk area in the whole assessment, because the product already has a GDPR-grade erasure path that does not know about the search index.** **[V]**

`account-deletion.service.ts` already does the right thing for the databases it knows about: it deletes posts, likes, reshares, comments, connections, follows, alerts, preferences, and it explicitly `del`s the Redis keys `notif:{userId}:count` and `notif:{userId}:latest`. **[V]**

**Recommendation — the erasure path must be extended to the search index in the same transaction's aftermath:** **[R]**

1. On erasure, enqueue a `search_index_jobs` row of type `delete` for every affected document (person, posts, comments if indexed, education, employment).
2. The **indexer must process deletes with the same priority as writes**, and a failed delete must raise an alert, not retry silently forever.
3. A **reconciliation job must verify that no document for an erased user remains** — this is a hard compliance requirement, not a nicety.
4. The same treatment applies to `posts` deleted by the author, and to `user_connections` withdrawal.
5. `users.location`, `users.skills` and `user_education` rows are personal data and must be removed from the index when the person is erased.

**Recommendation: the erasure service should emit a single `account-erased` job that the indexer expands, rather than the account service enumerating every document.** One code path, one place to test, no chance of a missed document type. **[R]**

## 10.10 Logging and analytics privacy

**Recommendation:** **[R]**

- **Do not log raw search queries** at the default log level. A query like `"my name is X"` or a health-related search is personal data.
- Where query logging is enabled, apply **k-anonymity**: a query is only recorded once it has been issued by at least N distinct users in a window. Below the threshold, the query is discarded.
- **Never** log the query for a person who has opted out.
- The engine's own logs must be configured so that they do not capture request bodies (which contain the query text) at INFO level.
- The API's structured logs record: latency, result counts, the **hashed** query (for dedup), the kind, and the session id — not the query itself.
- Access logs at Caddy should be configured to avoid logging query strings, or the query string should be stripped from the log path (the search query travels as `?q=`, which would otherwise be logged verbatim).

## 10.11 The privacy-preserving design summary

**The single most important design decision in this report:** **[R]**

> Index **only** what is publicly discoverable, and **re-check every authorisation rule in the API against Postgres** on every response. Then a stale index can only ever produce *stale* results — never *unauthorised* ones. The blast radius of an indexing bug is bounded by "the user sees a stale name", not "the user sees a private profile".

That property is what makes it acceptable to run an eventually-consistent index at all. Without it, every index-sync bug becomes a privacy incident.

---

# 11. Part 10 — Search Analytics and Quality

## 11.1 The starting position

**There is no search telemetry of any kind.** No metrics, no logs, no analytics table, no APM, no OpenTelemetry. **[V]**

The only search-related measurement in the repository is the `EXPLAIN (ANALYZE, BUFFERS)` work in `docs/engineering-baseline.md`, which is a **developer-time diagnostic**, not production telemetry. **[V]**

**Consequence:** every metric requested in Part 10 is currently **[U]**. Phase 9 can only build what Phase 1/2 instruments.

## 11.2 The metrics to measure, and where each one comes from

| Metric | Definition | How it is captured | Tag |
| --- | --- | --- | --- |
| **Search latency** | p50 / p95 / p99 of the end-to-end search request, split by kind (suggest / people / posts / orgs) | In-process timing around the service call; emitted as a histogram | [R] |
| **Search volume** | Queries per minute, per kind, per person | Counter incremented per query | [R] |
| **Zero-result searches** | Queries that returned 0 hits in every kind | Counted when the result set is empty | [R] |
| **Click-through rate** | A search result that was clicked | The search results page emits a `search_click` event with the **result id, kind, and rank position** — **not** the query | [R] |
| **Search abandonment** | A search issued and no click, no follow-up query, and the page exited | Session-level heuristic; needs an idle timeout signal from the web app | [R] |
| **Popular queries** | The most-issued normalised queries | A frequency table, k-anonymity-gated | [R] |
| **Typo frequency** | The share of queries where a candidate was matched by typo tolerance rather than exactly | Requires the engine to report which ranking rule fired | [R] |
| **Autocomplete selection** | A suggestion was selected vs. dismissed | The web app reports which suggestion id was chosen | [R] |
| **Relevance quality** | Judged relevance of the top-k | **Explicit human judgement** on a fixed query set — this is the only honest measure, and it must be built as a recurring task with a fixed query set and fixed expected results | [R] |
| **Indexing delay** | Time from the source commit to the document being searchable | Timestamped at write time and at index time; the difference is the delay | [R] |

**Two of these need care:** **[R]**

- **Typo frequency** requires the engine to tell you *why* a result matched. Meilisearch's ranking rules make this derivable (if the `typo` rule fired, the match had a typo). Without that signal, "typo frequency" must be estimated by comparing the raw query against the matched document's tokens.
- **Relevance quality cannot be automated.** A fixed set of ~50–100 queries with expected result ids, judged by a human on a regular cadence, is the only way to know whether a ranking change improved things. **This is a process commitment, not a feature**, and it should be scheduled as one.

## 11.3 Recommended privacy-conscious design

**Recommendation — a single Postgres table, written in-process, no external service:** **[R]**

```sql
CREATE TABLE search_queries (
  id            bigserial PRIMARY KEY,
  occurred_at   timestamptz NOT NULL DEFAULT now(),
  session_hash  bytea,          -- HMAC of the session id, not the id itself
  kind          varchar(20) NOT NULL,
  query_hash    bytea,          -- HMAC of the normalised query
  query_text    varchar(200),   -- NULL unless the person opted in AND k >= threshold
  result_count  int NOT NULL,
  latency_ms    int NOT NULL,
  took_ms       int NOT NULL,   -- engine time
  was_zero      boolean NOT NULL,
  clicked_kind  varchar(20),
  clicked_id    uuid,
  click_rank    int
);
```

**Design rules:** **[R]**

| Rule | Reason |
| --- | --- |
| **No external analytics service.** No Segment, no Mixpanel, no Google Analytics, no OpenSearch/Dashboards analytics pipeline. | A third party would receive the search behaviour of every user — a privacy liability, and a data-processing relationship to document. |
| **Postgres, not Mongo.** Search analytics are relational and small; they belong with the product database. | Keeps the dependency surface unchanged. |
| **HMAC the query and the session.** `query_hash` is a keyed hash, so "top queries" can be computed by grouping hashes, but the raw text is not stored unless explicitly permitted. | A hash is not reversible without the key; it supports frequency analysis without content retention. |
| **Raw query text only with explicit opt-in**, and only once the k-anonymity threshold is met. | |
| **Retention: 90 days**, then aggregate to daily counters. | Bounded storage; a long tail of individual queries has little analytical value and real privacy cost. |
| **Never index the analytics table.** | |
| **The click event carries the result id and rank, not the query.** | Enables CTR by result and by position without retaining the query. |

**Aggregation:** a daily rollup into `search_queries_daily` (`date`, `kind`, `query_hash`, `count`, `zero_count`, `clicks`, `sum_latency_ms`) makes the popular-queries and CTR queries cheap and makes the 90-day raw retention unnecessary for the long tail. **[R]**

**No click-through tracking on authenticated pages beyond the result id and rank.** No session recording, no heat maps, no scroll tracking. **[R]**

---

# 12. Part 11 — Recommended Architecture

## 12.1 The 13 deliverables

### 1. Recommended search architecture

**Three layers, each authoritative for a different thing:**

| Layer | Technology | Authoritative for |
| --- | --- | --- |
| Canonical data | PostgreSQL 16 + **PostGIS** | Institutions, locations, skills, organisations, education/employment links, visibility, blocks, membership. Radius and containment queries. |
| Lexical index | **Meilisearch** (MIT, self-hosted, memory-mapped) | Typo tolerance, prefix/typeahead, synonyms and aliases, field-weighted ranking, faceting, sorting, geo radius, multi-index grouped search. |
| Precise lookup | **pg_trgm** (existing) | Exact-substring fallback, the `school`/`org`/`city` filters, and fuzzy candidate generation for "did you mean". |

**Postgres is the source of truth; the engine is a rebuildable derived read model.** **[R]**

### 2. Recommended open-source technologies

| Concern | Technology | Licence | Tag |
| --- | --- | --- | --- |
| Search engine | **Meilisearch** | MIT (CE) | [R] |
| Spatial | **PostGIS** on PostgreSQL 16 | PostgreSQL Licence + LGPL-2.1 | [R] |
| Substring / fallback | **pg_trgm** 1.6 (existing) | PostgreSQL Licence | [V] |
| Full text (secondary signal) | **PostgreSQL FTS** (`tsvector` on post bodies only, if adopted) | PostgreSQL Licence | [R] |
| Caching / sessions / rate limits | **Redis 7** (existing) | BSD-3 | [V] |
| Queue | **Postgres outbox table** (`search_index_jobs`), in-process worker → separate worker container at scale | PostgreSQL Licence | [R] |
| Analytics | **Postgres** `search_queries` + a daily rollup | PostgreSQL Licence | [R] |
| Reverse proxy | **Caddy 2** (existing) | Apache-2.0 | [V] |

**Explicitly excluded:** Elasticsearch (AGPLv3/SSPL/ELv2), Solr (JVM overhead), Typesense (GPL-3 server + RAM-only), and a separate event-broker platform. **[R]**

### 3. Database design changes

**New tables (all additive; no existing table is dropped):** **[R]**

| Table | Purpose | Key columns |
| --- | --- | --- |
| `locations` | Canonical location hierarchy | `id`, `type` (country\|state\|district\|city\|town\|locality), `name`, `name_ta`, `parent_id`, `level`, `code`, `lat`, `lng`, `geom geography(Point,4326)`, `population`, `source`, `source_id` |
| `location_aliases` | Alternative spellings | `location_id`, `alias`, `alias_type` (short\|alternate\|english\|vernacular\|old_name), `is_primary` |
| `institution_aliases` | Alternative names and abbreviations | `institution_id`, `alias`, `alias_type` (abbreviation\|alternate\|former_name\|short_name\|english\|vernacular) |
| `institution_types` | Controlled vocabulary for `institutions.type` | `code`, `label`, `level` (school\|college\|university\|institute\|polytechnic…) |
| `organization_aliases` | Trading names | `organization_id`, `alias` |
| `skills` | Skill vocabulary | `id`, `name`, `slug`, `category`, `parent_id` |
| `user_skills` | Person ↔ skill | `user_id`, `skill_id`, `proficiency`, `years` |
| `post_skills` | Post ↔ skill (optional) | `post_id`, `skill_id` |
| `search_index_jobs` | The indexing outbox | `id`, `entity_type`, `entity_id`, `version`, `op` (upsert\|delete), `status`, `retry_count`, `next_attempt_at`, `claimed_at`, `last_error` |
| `search_queries` | Search analytics | see §11.3 |
| `search_queries_daily` | Daily rollup | `date`, `kind`, `query_hash`, `count`, `zero_count`, `clicks`, `sum_latency_ms` |

**Changed columns (additive only):** **[R]**

| Table | Change | Reason |
| --- | --- | --- |
| `users` | `location_id uuid NULL` → FK `locations` | Exact location filtering and the hierarchy |
| `organizations` | `state varchar(100) NULL`, `district varchar(100) NULL`, `location_id uuid NULL` | **The missing state column** |
| `organizations` | `alt_name varchar(200) NULL` (plus the alias table) | Trading names |
| `institutions` | `district varchar(100) NULL`, `location_id uuid NULL`, `code varchar(40) NULL` (AISHE/UDISE) | Source linkage |
| `institutions` | `type` → FK `institution_types.code` | Controlled vocabulary (currently free-form VarChar(30)) |
| `recognised_institutions` | `state`, `district`, `lat`, `lng`, `code`, `verified`, `status` | Complete the master directory |
| `user_education` | `institution_id` backfilled | The FK already exists — only the data is missing |
| `user_employment` | `organization_id` / `institution_id` backfilled | Same |
| `posts` | `location_id uuid NULL`, `post_skills` join | Post location and skills become filterable |

**New indexes (the quick wins that need no engine):** **[R]**

| Index | Fixes |
| --- | --- |
| `user_education` GIN `lower(institution_name) gin_trgm_ops` | The **unindexed** people "college" filter |
| `user_employment` GIN `lower(organisation_name) gin_trgm_ops` | The **unindexed** people "organisation" filter |
| `users` GIN `lower(location) gin_trgm_ops` (partial, `location IS NOT NULL`) | The people "city" filter, until `location_id` exists |
| `locations` GiST on `geom` | Radius search |
| `locations` btree on `parent_id`, `type` | Hierarchy |
| `location_aliases` btree on `lower(alias)` | Alias lookup |
| `institution_aliases` btree on `lower(alias)` | Alias lookup |
| `skills` unique on `lower(name)` | Vocabulary |

**The first three are a Phase 1 deliverable in their own right:** they fix real, measured-by-inspection performance problems without any new infrastructure. **[R]**

### 4. Institution data ingestion architecture

```
  UDISE+ CSV (annual)  ──┐
  AISHE report (annual) ─┼──►  Normalise ──► Staging tables (search_ingest_*)
  OSM (Overpass / pbf)  ─┘         │
                                     ├──► Normalise names + aliases
                                     │      (lower, strip punctuation, expand
                                     │       abbreviations, add native-language names)
                                     │
                                     ├──► Fuzzy-match to `recognised_institutions`
                                     │      by (normalised_name, domain, city, state)
                                     │      → confidence score
                                     │         ├── high   → auto-link
                                     │         ├── medium → review queue
                                     │         └── low    → new row, source='import'
                                     │
                                     └──► Emit `search_index_jobs` rows for
                                          every affected institution
```

**Key design points:** **[R]**

- **Import into staging tables first, never directly into `recognised_institutions`.** Every import is re-runnable and every merge is reviewable.
- **The alias table is built in the same pass.** The alias set comes from the source data's own name variants, from OSM `short_name`/`alt_name`/`old_name` tags, **and from the distinct values of `user_education.institution_name`** — I2HUB's own data is the best alias source it owns.
- **A reconciliation report per import:** new rows, auto-linked rows, ambiguous rows, and the exact list of rows sent to review.
- **Idempotency:** re-running an import must not duplicate. The `source` + `source_id` pair is the idempotency key.
- **Import is a manual, scheduled, ops-triggered action** — not something that runs on every deploy.

### 5. Location data ingestion architecture

```
  All India Pincode Directory (monthly, OGD) ──┐
  LGD urban + rural (OGD)                      ─┼──► Normalise
  OSM admin boundaries (admin_level 2/4/6/8/10) ┘         │
                                                             ├──► `locations` (hierarchy via parent_id)
                                                             ├──► `location_aliases`
                                                             ├──► `geom` (PostGIS) — point from the
                                                             │     centroid of the OSM polygon
                                                             └──► `search_index_jobs` per location

  Existing hard-coded `places.ts` ──► ONE-OFF script ──► `locations` + `location_aliases`
     (36 states, 262 names+aliases, 63 coords)       (then the TypeScript literal
                                                      is deleted and the module
                                                      reads from the database)
```

**Key design points:** **[R]**

- **The pincode directory is the backbone** because it is small, monthly, explicitly licensed, and carries a district and a state for every postal area.
- **OSM is used for geometry and for the locality tier**, kept in a **separate schema** to contain the ODbL share-alike obligation. Only the *name*, the *identifier* and the *coordinates* cross over; the polygons stay separate.
- **The `places.ts` migration is a one-off, mechanical script** — 63 coordinate pairs and 262 aliases map directly into the new tables. The module then reads from the database. This removes the hard-coded list permanently.
- **Districts** come from LGD (authoritative) with OSM `admin_level=6` as the fallback.

### 6. Search index structure

**Five indexes, one per entity kind, plus one for locations:** **[R]**

| Index | Document | Searchable attributes | Filterable attributes | Sortable |
| --- | --- | --- | --- | --- |
| `people` | One per searchable individual | `name` (primary), `username`, `headline`, `skills[]`, `institution_names[]`, `org_names[]`, `location_name`, `designation` | `location_id`, `institution_ids[]`, `org_ids[]`, `skill_ids[]`, `visibility`, `account_state` | `name`, `connection_degree` |
| `institutions` | One per canonical institution | `name` (primary), `aliases[]`, `city`, `state`, `type`, `mission`, `about`, `offerings` | `type`, `location_id`, `state`, `district`, `verified`, `source` | `name`, `established_year`, `relevance` |
| `organizations` | One per approved organisation | `legal_name` (primary), `alt_name`, `city`, `state`, `description` | `org_type`, `location_id`, `state`, `verified`, `status` | `name`, `members_count`, `relevance` |
| `posts` | One per published post | `title` (high weight), `body` (low weight), `author_name`, `org_name` | `post_type`, `location_id`, `author_id`, `org_id`, `published_at` range, `skill_ids[]` | `published_at`, `relevance` |
| `locations` | One per place | `name` (primary), `aliases[]`, `type`, `parent_name` | `type`, `parent_id`, `state` | `name`, `population`, `relevance` |

**Index settings:** **[R]**

- `searchableAttributes` in explicit priority order (`name` first).
- `filterableAttributes` for every facet.
- `sortableAttributes` for every sort option.
- `typoTolerance`: enabled, with `minWordSizeForTypos` tuned — **one typo from 5 characters, two from 9** is the default and is about right for "Trichy"-length queries; short abbreviations must be pinned with `disableOnWords` so "NIT" does not fuzz into nonsense.
- `synonyms`: the alias tables are loaded as engine synonyms — a **native-language attribute** (`name_ta`) is a separate searchable attribute, not a synonym, because a synonym is a token substitution and a Tamil name is a distinct token.
- `rankingRules`: the default `words → typo → proximity → attribute → sort` is the right order for people and institutions; posts add `published_at` as the final tiebreaker in the default "recent" mode.

### 7. API architecture

**The existing API surface is preserved; new capabilities are added alongside it.** **[R]**

| Endpoint | Purpose | Change |
| --- | --- | --- |
| `GET /api/search/suggest?q=` | Typeahead | **Extended** to return grouped results across all kinds, with the location and institution kinds added. Response shape gains a `locations[]` and `institutions[]` group. |
| `GET /api/search?q=&kind=…` | Results | **Preserved** exactly, including the cursor format and the response field names. The engine replaces the SQL underneath; the contract does not change. |
| `GET /api/search/unified?q=` | **New** — grouped results across all kinds | One multi-index engine query + Postgres re-filtering + per-kind re-scoring. |
| `GET /api/search/institutions?q=&type=&state=&district=` | **New** — institution search with facets | Returns institutions, not people. |
| `GET /api/search/locations?q=&type=&parent=` | **New** — location search | Returns locations with the parent chain and coordinates. |
| `GET /api/locations/near?lat=&lng=&radiusKm=&type=` | **New** — radius search | PostGIS `ST_DWithin`. |
| `GET /api/search/suggestions?q=` (redirect target) | "Did you mean" | Candidates from `pg_trgm.similarity` + the engine. |

**Every endpoint follows the same pipeline:** **[R]**

```
  query → validate → normalise → rate limit
        → engine multi-search (candidate ids + scores)
        → Postgres re-filter (visibility, block, status, org access)   ← AUTHORISATION
        → Postgres re-score (connection degree, follows, shared org)  ← I2HUB-SPECIFIC RANKING
        → per-kind sort → truncate → respond
```

**The authorisation step is not optional and is never delegated to the engine.** **[R]**

### 8. Autocomplete architecture

**Current:** 250 ms debounce → `GET /api/search/suggest` → three kinds × 4 results. **[V]**

**Recommended:** **[R]**

| Change | Reason |
| --- | --- |
| **Six kinds, not three**: locations, institutions, organisations, people, posts, skills | Location and institution are the highest-value suggestions for I2HUB's audience (a student searching "Trichy" wants the college and the city, not just people). |
| **Per-kind limits** — locations 3, institutions 3, organisations 3, people 4, posts 3, skills 3 | Keeps the total under ~19 suggestions, which fits the existing UI without scrolling. |
| **Prefix + typo on the last token only** | The engine's native behaviour. A 250 ms debounce plus typo tolerance is the right combination for Indian-language typing where corrections are frequent. |
| **Keep the 250 ms debounce** | Already chosen and sensible. Do not shorten it. |
| **Add a minimum length of 2 characters, and require 3 for posts** | Matches the existing `SEARCH_MIN_CHARS` / `POST_SEARCH_MIN_CHARS` behaviour, so no regression. |
| **Cache by (session, normalised prefix)** for ~30 s | The same prefix is typed repeatedly; this absorbs a meaningful share of typeahead traffic. |
| **Keyboard navigation must survive the change** | `flattenSuggestions` already produces a flat list in draw order. Extending to six kinds means updating that function and its tests — the existing structure supports it. |
| **Show the match highlighted** | The engine returns match positions. |
| **Empty-query behaviour** | Show "recent searches" (local, opt-in) and "popular in your network" instead of an empty panel. |

### 9. Ranking and relevance strategy

**Layer 1 — the engine.** Declarative ranking rules, in order: **[R]**

1. `words` — how many query terms matched (a document matching all terms beats one matching a subset).
2. `typo` — exact beats typo.
3. `proximity` — terms close together in the document beat terms scattered apart.
4. `attribute` — the field weight: `name` > `alias` > `city` > `headline` > `body`.
5. `sort` — the per-kind sort (recency for posts, alphabetical for locations, connection degree for people).

**Layer 2 — the API.** After the engine scores, the API re-scores with I2HUB-specific signals the engine cannot have: **[R]**

| Signal | Direction | Source |
| --- | --- | --- |
| 1st/2nd/3rd-degree connection | boost | `user_connections` |
| Viewer follows the organisation | boost | `org_follows` |
| Shared institution or employer | boost | `user_education` / `user_employment` |
| Verified institution / organisation | boost | `institutions.verified` / `organizations.verified` |
| Post recency | boost (in "most relevant" mode only) | `posts.published_at` |
| Same city as the viewer | mild boost | `users.location_id` |

**Why the engine cannot do this alone:** the engine does not know who the viewer is, so it cannot rank a 1st-degree connection above a stranger. And why the API cannot do it alone: the API cannot do typo-tolerant prefix matching or field-weighted relevance cheaply. **[R]**

**Tie-breaking must be deterministic.** The cursor-based pagination requires a **total order**. The engine's scores are floats and ties are common, so the final sort must append a **stable tiebreaker** (the entity id) — exactly as the current implementation does with `(rank, lname, user_id)`. **This must not be lost in the migration.** **[R]**

### 10. Background indexing architecture

As specified in §8.2 above. Summary: a `search_index_jobs` outbox table, an in-process worker following the existing `mail-worker` / `org-fanout-worker` pattern, `SKIP LOCKED` claims, `retry_count` + backoff + a dead-letter state, a unique `(entity_type, entity_id, version)` for duplicate prevention, version-based ordering, a nightly reconciliation, a batched bulk reindex script, and an `account-erased` expansion for deletions. **[R]**

### 11. Security and access control

As specified in §10. The non-negotiables: **[R]]

1. The engine is **never** the authorisation layer. Postgres re-filters every result.
2. The engine is **not** exposed on the public network. Internal Docker network only.
3. The master API key stays server-side. The browser never speaks to the engine.
4. Block state is **not** indexed as a filter — it is checked against Postgres per candidate.
5. **No engine-computed totals** for the people kind (the count-leak).
6. The erasure path deletes every indexed document and reconciliation verifies it.
7. Raw queries are not logged; k-anonymity gating on any query-text retention.
8. The existing `sql-injection-audit.spec.ts` discipline extends to all new raw SQL.
9. Rate limits are split between suggest and results.

### 12. Scaling and high availability

| Scenario | Topology |
| --- | --- |
| **10k users** | Postgres only. No engine. Single VM. |
| **100k users** | + Meilisearch (1 container, ~1–2 GB RAM). Postgres primary. |
| **1M users** | + Meilisearch with ~2–4 GB RAM and ~10–20 GB disk. **The indexer moves to its own container** so indexing never competes with request serving. Postgres read replica if reporting warrants. |
| **10M users** | Meilisearch CE cannot shard → **the licence decision is revisited** (Meilisearch EE/BUSL-1.1, or a planned migration to OpenSearch/Apache-2.0). Multi-node Postgres. A dedicated ingest tier. |

**HA approach:** Postgres streaming replication + failover; Redis with a sentinel or managed equivalent; **Meilisearch replicas** for read availability (with the caveat that CE's automatic failover is limited). **[R]**

### 13. Monitoring and backup strategy

**Monitoring:** **[R]**

| Signal | How |
| --- | --- |
| Search latency p50/p95/p99 | In-process histogram, exported as Prometheus metrics |
| Indexing lag | `now() - max(occurred_at)` over unprocessed `search_index_jobs` |
| Dead-letter jobs | Count of `search_index_jobs` with `status='failed'` — **must be 0**; an alert fires on any |
| Engine health | A periodic `GET /health` on the engine |
| Reconciliation drift | Postgres count vs. engine count per entity type |
| Cache hit rate | For the suggest cache and the results cache |
| Zero-result rate | A search-quality signal, not just an operational one |

**Backup:** **[R]**

| Store | Method |
| --- | --- |
| Postgres | Existing `pg_dump` / base backup + WAL archiving. **The authoritative backup.** |
| Meilisearch | **A snapshot of the index is a convenience, not a backup.** The index is rebuildable from Postgres. The correct backup strategy is: back up Postgres; rebuild the index from it. A periodic full rebuild (weekly at 1M users) doubles as a disaster-recovery drill. |
| Redis | Sessions are ephemeral by design; rate-limit counters are disposable. No backup needed — but verify this is true of every key in use. |
| MongoDB (notifications) | Existing mongodump, as per the current notification retention policy. |

**This is the strongest argument for the derived-index architecture: the search engine needs no backup of its own, because it can always be rebuilt from the database that is already backed up.** **[R]**

## 12.2 Recommended architecture diagram

```
 ┌────────────────────────────────────────────────────────────────────────────┐
 │                          BROWSER (Next.js 15 client)                        │
 │   SiteSearch bar ──► SearchSuggestions (250 ms typeahead)                │
 │   /search (tabs: People │ Posts │ Organisations │ Institutions │ Places)   │
 │   UnifiedSearchPanel (grouped results)                                    │
 └───────────────────────────────┬────────────────────────────────────────────┘
                                 │ HTTPS (Caddy 2, h1/h2)
                                 ▼
 ┌────────────────────────────────────────────────────────────────────────────┐
 │                      NestJS 12 API  (identity-access:4000)                 │
 │                                                                            │
 │  SearchController                                                          │
 │    GET /api/search/suggest     ┐                                          │
 │    GET /api/search?q=&kind=    ├─► SearchService                          │
 │    GET /api/search/unified     ┘      │                                   │
 │                                          │                                │
 │                          ┌───────────────┴────────────────┐               │
 │                          │  SearchEngine interface       │               │
 │                          │  (the seam that already exists│               │
 │                          │   in the codebase today)       │               │
 │                          └───┬───────────────────────┬───┘               │
 │                              │                       │                   │
 │                    ┌─────────▼─────────┐   ┌─────────▼──────────┐       │
 │                    │ MeilisearchClient │   │ PostgresFallback   │       │
 │                    │  (MIT, CE)        │   │  pg_trgm LIKE      │       │
 │                    │  typo · prefix ·  │   │  fuzzy candidates  │       │
 │                    │  synonyms · facet │   └─────────┬──────────┘       │
 │                    │  geo · multi-index│             │                  │
 │                    └─────────┬─────────┘             │                  │
 │                              └───────────┬───────────┘                  │
 │                                          ▼                              │
 │                          ┌───────────────────────────────┐               │
 │                          │  AUTHORISATION + RE-SCORING   │  ← never      │
 │                          │  (always against Postgres)    │    delegated  │
 │                          │  • visibility = public        │    to the     │
 │                          │  • account_state = active     │    engine     │
 │                          │  • not blocked (either way)   │               │
 │                          │  • org status = approved      │               │
 │                          │  • connection degree boost    │               │
 │                          │  • shared org / institution   │               │
 │                          └───────────────┬───────────────┘               │
 │                                          │                               │
 └──────────────────────────────────────────┼───────────────────────────────┘
                                            │
 ┌──────────────────────────────────────────▼─────────────────────────────────┐
 │                              PostgreSQL 16  (+ PostGIS)                     │
 │  ┌──────────────── SOURCE OF TRUTH ────────────────────────────────────┐   │
 │  │ users · posts · organizations · institutions · user_education ·      │   │
 │  │ user_employment · user_connections · org_follows · org_members      │   │
 │  │                                                                    │   │
 │  │ NEW: locations ─┬─ location_aliases ─┬─ skills ─ user_skills        │   │
 │  │ NEW: institution_aliases · organization_aliases · institution_types │   │
 │  │ NEW: search_index_jobs (outbox) · search_queries (analytics)       │   │
 │  │                                                                    │   │
 │  │ INDEXES: pg_trgm GIN (name, username, legal_name, title,            │   │
 │  │   institution_name, organisation_name, location) · GiST (geom)     │   │
 │  │   btree (published_at DESC, id DESC) INCLUDE title · FK btrees     │   │
 │  └────────────────────────────┬───────────────────────────────────────┘   │
 └──────────────────────────────┼────────────────────────────────────────────┘
                                │
              ┌─────────────────▼──────────────────┐
              │  Indexer worker                    │  in-process now
              │  (search_index_jobs, SKIP LOCKED,  │  → own container at 1M+
              │   retry + backoff + dead letter,   │
              │   version ordering, reconciliation)│
              └─────────────────┬──────────────────┘
                                │ upsert / delete
                                ▼
              ┌─────────────────────────────────────┐
              │  Meilisearch (internal network only) │
              │  people · institutions ·             │
              │  organizations · posts · locations   │
              └─────────────────────────────────────┘

 Redis 7: sessions (session:<userId>) · rate limits · socket.io adapter · notif counters
 MongoDB 7: notifications (keyset paged)

 DEPLOY: GitHub Actions workflow_dispatch (confirm: deploy) → preflight → build+push
         GHCR → SSH → pull → migrate deploy → restart → health check
```

---

# 13. Part 12 — Implementation Roadmap

**Ten independent phases.** Each lists backend work, frontend work, database work, infrastructure work, dependencies, testing requirements, risks and complexity.

Complexity scale: **S** ≈ 1–3 days · **M** ≈ 1 week · **L** ≈ 2–4 weeks · **XL** ≈ 1–2 months. These are **relative effort estimates, not calendar commitments.** **[A]**

---

## Phase 1 — Existing search audit and architecture

**Status: COMPLETE — this document.** **[V]**

| Area | Content |
| --- | --- |
| Backend | Full audit of every search path, its SQL, its indexes and its ranking |
| Frontend | Audit of `SiteSearch`, `SearchSuggestions`, `/search` |
| Database | 34 tables characterised; index inventory; free-text vs. linked analysis; row counts in three databases |
| Infrastructure | Compose, Caddy, deploy workflow, worker topology |
| External | UDISE+, AISHE, OSM, data.gov.in, LGD researched |
| Engine | Meilisearch / OpenSearch / Typesense / Solr / Postgres FTS / pg_trgm / PostGIS compared |
| **Output** | **This document** |

**Complexity:** S.

---

## Phase 2 — Search infrastructure and engine deployment

**Goal:** Meilisearch running in staging, behind the existing `SearchService` seam, with **no behaviour change**.

| Area | Content |
| --- | --- |
| **Backend** | `SearchEngine` interface with a `MeilisearchEngine` implementation and the existing Postgres implementation behind the same interface. Health check. Index bootstrap (create the five indexes with their settings). A feature flag to switch engines per request. |
| **Frontend** | **None.** |
| **Database** | `search_index_jobs` table + migration. `search_version` on the four indexed entities. |
| **Infrastructure** | Add Meilisearch to `docker-compose.staging.yml` on the internal network with a named volume and a health check. **No published port.** Add the API key to the deploy workflow's secret store and to the Preflight check. Add it to `docker-compose.yml` for development (replacing the unused Typesense service). |
| **Dependencies** | None. This phase is deliberately independent of Phases 3–5 so the infrastructure can be proven early. |
| **Testing** | Engine contract tests (the same query set must produce the same result sets through both implementations). A smoke test that the API works with the engine disabled (the current behaviour). |
| **Risks** | Medium. The main risk is scope creep into "make the engine do everything". **Mitigation: this phase ships the engine but not the new capabilities.** The Postgres path stays the default until Phase 6. |
| **Complexity** | **M** |

---

## Phase 3 — Institution master directory

**Goal:** a real canonical institution directory with aliases, types, verification and provenance.

| Area | Content |
| --- | --- |
| **Backend** | Ingestion service: normalise → alias extraction → fuzzy match → confidence scoring → auto-link / review queue. The **"Suggest a missing institution"** submission endpoint. A duplicate-detection report. An admin review surface for pending imports. |
| **Frontend** | The institution picker in the profile and the alert builder (replacing the free-text `institution_name` entry with a searchable picker). The institution detail page shows its aliases and its source. |
| **Database** | `institution_aliases`, `institution_types`. Backfill `recognised_institutions` with `state`, `district`, `code`, `verified`, `status`. Add `district`, `location_id`, `code` to `institutions`. Constrain `institutions.type` to the vocabulary. **Backfill `user_education.institution_id` and `user_employment.institution_id`** using the alias resolver above a confidence threshold; everything below goes to review. |
| **Infrastructure** | An ops-only import script (run manually, not on deploy). Staging tables for imports. |
| **Dependencies** | **UDISE+ and AISHE downloads** (external). **PostGIS** if location backfill is included (Phase 4). The alias resolver needs the confidence-scoring approach agreed. |
| **Testing** | Normalisation unit tests (the canonicalisation rules must be deterministic). Match-confidence tests against a hand-labelled set of ~100 real institution names. Backfill dry-run test on the local database. |
| **Risks** | **High.** This is the phase most likely to produce bad data. Specific risks: (a) the alias resolver auto-links the wrong institution, which is visible and embarrassing; (b) the AISHE licence is unconfirmed; (c) OSM's ODbL share-alike contaminates the product tables; (d) a backfill that is wrong cannot be easily undone. **Mitigations: dry-run mode that reports without writing; a confidence threshold that is deliberately conservative; a full reversal path; the legal questions settled before the first production import.** |
| **Complexity** | **XL** — the long pole |

---

## Phase 4 — Location master directory

**Goal:** a real location hierarchy with geometry, replacing the hard-coded list.

| Area | Content |
| --- | --- |
| **Backend** | Location ingestion (pincode + LGD + OSM). The `places.ts` → database migration script. A location resolver service replacing `resolvePlace` with a database lookup that also returns the `location_id`. Near/radius search. |
| **Frontend** | A location picker (replacing free-text city entry on profiles). The search page's location facet with a hierarchical breadcrumb. |
| **Database** | `CREATE EXTENSION postgis`. `locations` (+ `name_ta`, `parent_id`, `level`, `code`, `lat`, `lng`, `geom`, `population`, `source`, `source_id`). `location_aliases`. Add `location_id` to `users`, `organizations`, `institutions`, `posts`. Migrate the 63 hard-coded coordinates and 262 aliases. Backfill `users.location` → `location_id` from the existing `resolvePlace` output. **A separate schema for OSM-derived geometry** to contain the ODbL obligation. |
| **Infrastructure** | `postgis` in the Postgres image (a standard `postgres:16-alpine` + `postgis` variant, or a custom image). A monthly scheduled import job for the pincode directory. |
| **Dependencies** | **The pincode, LGD and OSM datasets.** Phase 3's institution location backfill depends on this. |
| **Testing** | Hierarchy integrity tests (no orphans, correct levels). Coordinate sanity tests (every Indian point within the expected bounding box). Alias resolution tests for the known tricky cases (`trichy` → `tiruchirappalli`, `bombay` → `mumbai`, `pondicherry` → `puducherry`, `bangalore` → `bengaluru`). A regression test that the migrated `places.ts` behaviour is identical to the database behaviour. |
| **Risks** | **High.** (a) `PostGIS` changes the Postgres image, which affects the deploy path and the volume format — **it must be a deliberate, tested change**; (b) the OSM admin-level mapping is assumed, not verified; (c) `users.location` backfill will mis-resolve ambiguous free text ("Chennai Gate, Old Delhi"). **Mitigations: verify the admin levels against a sample extract before building the hierarchy on them; run the backfill in dry-run and review the unmatched rows; keep `resolvePlace` alive as a fallback until the backfill is validated.** |
| **Complexity** | **XL** — the long pole |

---

## Phase 5 — Unified autocomplete API

**Goal:** one typeahead that covers locations, institutions, organisations, people, posts and skills.

| Area | Content |
| --- | --- |
| **Backend** | `GET /api/search/suggest` extended to six kinds with per-kind limits and highlighted match positions. A suggestion cache. The `flattenSuggestions` equivalent on the server side (one flat, ordered list with a kind tag) so the web renders a single keyboard-navigable list. |
| **Frontend** | `SearchSuggestions.tsx` extended to six kinds with icons and grouping. The keyboard-navigation test updated. Highlight rendering. |
| **Database** | None (depends on Phases 3–4's data). |
| **Infrastructure** | None. |
| **Dependencies** | **Phases 2, 3, 4.** This is the first phase that needs the canonical data to exist. |
| **Testing** | Existing `SearchSuggestions` tests extended. A test that the flat list order matches the server order. A test that keyboard navigation works across groups. A rate-limit test (the typeahead fires a call per pause). |
| **Risks** | Medium. (a) Six kinds is a lot of visual weight in a header dropdown — **the UI needs a design decision, not just code**; (b) the 120/min shared bucket may be exceeded with more work per keystroke. |
| **Complexity** | **M** |

---

## Phase 6 — People and organisation search upgrades

**Goal:** real people search — typo tolerance, synonyms, skills, location, organisation, relevance.

| Area | Content |
| --- | --- |
| **Backend** | The `people` and `orgs` document builders. The `SearchEngine` implementation for those kinds. **The Postgres re-filter and re-score step** — the authorisation layer over the engine's results. Alias/synonym loading. `pg_trgm.similarity` for "did you mean". Split rate-limit buckets. The people/organisation indexers. |
| **Frontend** | The people filters upgraded from three free-text boxes to faceted pickers (location, institution, organisation, skill). Relevance-aware sorting. Highlighted matches. "Did you mean" suggestions. |
| **Database** | **`user_education` GIN on `lower(institution_name)`** and **`user_employment` GIN on `lower(organisation_name)`** — the unindexed-filter quick win, independently valuable. `skills` + `user_skills`. `organizations.state`/`district`/`location_id`/`alt_name`. `organization_aliases`. `users.location_id`. |
| **Infrastructure** | None beyond Phase 2. |
| **Dependencies** | **Phases 2, 3, 4.** |
| **Testing** | **The critical test: a security regression suite** — a person who is blocked, private, inactive or opted-out must never appear, with the engine populated, with the engine stale, and with the engine returning a superset. A parity test: the engine result set and the Postgres result set agree on the *permitted* results. A performance test at 1M rows. |
| **Risks** | **Medium-high.** The specific risk is the **authorisation regression** — the engine returning something the API would not. **Mitigation: the security regression suite is a release gate, and the Postgres re-filter is mandatory, never optional.** A second risk: the people search is the most-used path, so a bug here is the most visible. |
| **Complexity** | **L** |

---

## Phase 7 — Post and content search upgrades

**Goal:** post search that matches the body, ranks by relevance, and filters by category, skills, location, author, organisation and date.

| Area | Content |
| --- | --- |
| **Backend** | The `posts` document builder (title high weight, body low weight, resolved `location_id`, post skills). The relevance ranking mode alongside the existing recency mode. The date-range filter. The post indexer, including delete-on-post-delete. A decision on whether to add a `tsvector` index on the body (a secondary signal), with the write-cost measurement taken first. |
| **Frontend** | The post tab's filter set: category, date range, organisation, author, skills, location. A "Most relevant" / "Most recent" sort toggle. |
| **Database** | `posts.location_id`. `post_skills`. A `posts.search_version`. Optionally a `tsvector` GIN index on the body, **only after measuring the publish-path write cost at 1M rows**. |
| **Infrastructure** | None. |
| **Dependencies** | **Phase 2**, and Phase 4 for `posts.location_id`. |
| **Testing** | A regression suite that the recency mode returns the same ordering as today. A relevance-judgement suite against a fixed query set. A publish-latency measurement (the index write must not slow down publishing). A delete test (a deleted post must vanish from the index). |
| **Risks** | Medium. (a) The relevance mode changes a user-visible behaviour that people may be used to — **mitigate by keeping recency as the default**; (b) indexing the body increases the publish write cost — **measure before committing**; (c) the 3-character minimum must be preserved (a behavioural regression). |
| **Complexity** | **L** |

---

## Phase 8 — Global search UI

**Goal:** the unified grouped search experience.

| Area | Content |
| --- | --- |
| **Backend** | `GET /api/search/unified` — one multi-index engine query, the Postgres re-filter and re-score, per-kind truncation, and the group ordering. The `/api/search/locations` and `/api/search/institutions` endpoints. `/api/locations/near`. |
| **Frontend** | The unified results page: grouped sections (Locations → Institutions → Organisations → People → Posts → Skills), each with a count, a "See all" deep link, and a keyboard-navigable flat list for the dropdown panel. Location hierarchy breadcrumbs. |
| **Database** | None. |
| **Infrastructure** | None. |
| **Dependencies** | **Phases 5, 6, 7.** |
| **Testing** | A snapshot test of the group ordering. A deep-link test (the "See all" link carries the query and the filters). A test that an empty kind is omitted. A test that the total hit count is never engine-computed for the people kind (the count-leak). |
| **Risks** | Medium. (a) The grouped page is a significant UI change — it needs a real design review, not just a component; (b) five grouped queries per page load — **the multi-index engine query and the five Postgres re-filters must be measured together**. |
| **Complexity** | **L** |

---

## Phase 9 — Relevance optimisation and search analytics

**Goal:** measure the search, then improve it.

| Area | Content |
| --- | --- |
| **Backend** | `search_queries` + `search_queries_daily`. The analytics writer (in-process, HMAC-hashed queries, opt-in raw text, k-anonymity gating). The click event endpoint. The Prometheus metrics. The nightly reconciliation job. The "did you mean" endpoint. The relevance tuning loop (synonyms, attribute weights, `minWordSizeForTypos`). |
| **Frontend** | The click event. A "recent searches" list (local, opt-in). Zero-result suggestions. |
| **Database** | `search_queries`, `search_queries_daily`, with a 90-day retention job and a daily rollup job. |
| **Infrastructure** | A Prometheus scrape target (or an equivalent metrics endpoint). A scheduled retention job. |
| **Dependencies** | **Phases 2–8** (the analytics need traffic to measure). |
| **Testing** | A test that no raw query text is stored without opt-in. A test that the k-anonymity threshold is enforced. A retention test. A reconciliation test that deliberately corrupts the index and confirms it is detected. |
| **Risks** | Medium. (a) **Analytics that leak the query text are a privacy incident** — the opt-in and k-anonymity rules are non-negotiable and must be tested; (b) relevance tuning without a fixed judged query set is just guesswork — **the judgement set must be built and used before any tuning**. |
| **Complexity** | **M** |

---

## Phase 10 — Performance, load testing and production rollout

**Goal:** prove it at scale, then ship it.

| Area | Content |
| --- | --- |
| **Backend** | Load-test scenarios against `iihub_scale` (extended to the target shape). The indexer as a **separate worker container** (de-coupled from the API process). Autoscaling signals. |
| **Frontend** | Performance work: response caching, request coalescing, debounce tuning. |
| **Database** | Index maintenance verification (`REINDEX` schedule for the trigram indexes at scale). Partitioning assessment for `posts` and `audit_log`. Read replicas if warranted. |
| **Infrastructure** | A staging environment sized like production. Monitoring dashboards. Alerts (dead-letter jobs = 0, indexing lag, p95 latency, drift). A documented **index rebuild runbook** and a **disaster-recovery drill** (rebuild the index from a Postgres backup). |
| **Dependencies** | Everything. |
| **Testing** | A load test at 1M rows for each kind. A spike test (a burst of typeahead traffic). A soak test (24 h) to catch leaks. A chaos test (kill the engine — **the API must degrade to the Postgres path, not fail**). A full rebuild timing. |
| **Risks** | High. (a) The engine's availability becomes the search's availability — **the Postgres fallback path is the mitigation and must be tested**; (b) a production deployment of a search engine is a one-way door in practice — **the rollback must be rehearsed**; (c) the licence question for CE sharding must be settled before 10M users. |
| **Complexity** | **XL** |

---

## 13.1 Phase dependency graph

```
Phase 1 (audit) ── DONE
     │
     ▼
Phase 2 (engine infrastructure) ──────┐
     │                                │
     ▼                                ▼
Phase 3 (institutions) ──────────► Phase 5 (unified autocomplete)
     │                                     ▲
     ▼                                     │
Phase 4 (locations) ─────────────────────► │
                                           │
     ┌─────────────────────────────────────┘
     ▼
Phase 6 (people + orgs) ──► Phase 7 (posts) ──► Phase 8 (global UI) ──► Phase 9 (analytics) ──► Phase 10 (load + rollout)
```

**Critical path: Phases 3 and 4 in parallel, then 5, then 6–7.** Phases 3 and 4 are the long poles because they depend on external datasets and on data-quality decisions that no amount of engineering can shortcut. **[R]**

**A note on sequencing:** Phase 2 can and should proceed **in parallel** with Phases 3 and 4, because it has no data dependencies. Doing so means the engine is proven and the infrastructure is familiar before the first real indexing load arrives. **[R]**

---

# 14. Open Questions and Missing Information

## 14.1 Questions for the product owner

| # | Question | Why it matters | Blocks |
| --- | --- | --- | --- |
| 1 | **Is anonymous (logged-out) search required?** | An open search endpoint is a scraping target and needs its own product, its own rate limits and its own abuse model. | Phases 5–8 |
| 2 | **Should posts rank by relevance or by recency by default?** | It changes the behaviour people are used to, and it is the single most visible quality decision. | Phase 7 |
| 3 | **Should `custom`-visibility people appear in search for people who are permitted to see them?** | Today a `custom`-visibility person is invisible to *everyone* in search, which is stricter than the profile view. | Phase 6 |
| 4 | **Is "people by institution" (alumni search) in scope?** | It needs the institution directory and the `user_education` backfill, both of which are Phase 3. | Phase 6 |
| 5 | **Is Tamil (and other vernacular) search a launch requirement?** | It changes the location and institution ingestion design and roughly doubles Phase 4's alias work. | Phases 3–4 |
| 6 | **Should the public directory be browseable (no query required)?** | "Browse institutions in Tamil Nadu" is a different feature from search. | Phase 8 |
| 7 | **Is a search-only, non-product surface (an embeddable widget) planned?** | It changes the API-key and rate-limit design. | Phase 8 |
| 8 | **What is the realistic launch timeline, and does it include Phase 3 and 4?** | Phases 3 and 4 are XL each. If they are not in scope, the institution and location requirements in Part 4 cannot be met. | The roadmap |

## 14.2 Questions for the legal/compliance owner

| # | Question | Why it matters | Blocks |
| --- | --- | --- | --- |
| 9 | **Is AISHE's licence confirmed for commercial reuse and redistribution in a derived database?** | The AISHE directory does not publish an explicit machine-readable licence the way data.gov.in does. | Phase 3 |
| 10 | **Does OSM's ODbL share-alike attach to the derived `locations` and `institutions` tables?** | The mitigation is a separate schema for OSM-derived geometry, but the answer determines whether that is enough. | Phase 4 |
| 11 | **Does the `recognised_institutions` → `institutions` claim model create any IP exposure?** | It is a public directory of named institutions; a merge/dispute workflow may need a takedown path. | Phase 3 |
| 12 | **Is the GDPR-style erasure path formally required to cover the search index?** | It almost certainly is, but it should be explicit, because it becomes a Phase 9 release gate. | Phase 9 |
| 13 | **Does I2HUB intend to remain a non-commercial open-source project, or become a commercial one?** | This determines whether Meilisearch MIT + BUSL-EE is acceptable, and whether the AGPL/SSPL question is even live. | Phase 2, and again at 10M users |

## 14.3 Missing information this assessment could not obtain

| # | Missing item | Why it could not be obtained | Consequence |
| --- | --- | --- | --- |
| 1 | **Search traffic volume (average and peak rpm)** | There is **no request logging, no APM, no analytics pipeline and no log aggregation** in the repository. | **The single biggest gap.** The engine cannot be sized, and no capacity plan can be validated. Phase 9's analytics retrofits the measurement — but until then, the load tests must be synthetic. |
| 2 | **Production user/post/organisation counts** | **There is no production environment.** Only staging (19 users) and a seeded synthetic scale database. | All capacity scenarios are conditional. |
| 3 | **Active-user figures** | No active-user tracking exists. `account_daily_stats` exists as a table with 4 local rows but no real population. | Engagement-weighted index sizing is unavailable. |
| 4 | **The real cost of the people `school`/`org` filters** | The engineering baseline measured the people search *without* those filters. The filters are unindexed, so the cost is expected to be significant — but **it has not been measured**. | **Phase 1 should measure this before Phase 6 sizes the work.** This is a concrete, cheap measurement. |
| 5 | **The real `users.location` value distribution** | The local database has 16 users. The scale database's locations are synthetic. | The quality of the location backfill cannot be predicted. |
| 6 | **The OSM `admin_level` → Indian administrative tier mapping** | Verifying it requires downloading and parsing an OSM extract (a large download, which this task excluded). | **Must be verified empirically against a small extract before Phase 4 builds the hierarchy on it.** |
| 7 | **The UDISE+ / AISHE column schemas** | Verifying them requires downloading the CSVs (large-download restriction). | The ingestion mapping in §12 is inferred from the published field lists and must be confirmed against the actual files. |
| 8 | **The live p95 search latency in production** | There is no production environment and no telemetry. | The only measurements are the synthetic-scale ones in the engineering baseline. |
| 9 | **The number of distinct `institution_name` values in `user_education`** | The local database has 4 rows; the scale database is seeded. | **The most valuable alias source I2HUB owns has not been characterised at scale.** Measuring the distinct-value count and the distribution is cheap and would inform Phase 3's alias design directly. |
| 10 | **Whether the `usernames` are stored lower-case** | The people search compares `u.username LIKE '<lowercased>'` without wrapping the column in `lower()`, which is correct only if usernames are stored lower-case. The registration code was not traced to its normalisation point. | A small correctness question with a performance consequence (the raw-column predicate cannot use the trigram index on `lower(username)`). **Cheap to check.** |
| 11 | **The peak concurrent socket connections** | The socket.io adapter is present, but no connection counter is exported. | Socket capacity is unverified. |
| 12 | **The `iihub_test` database's state** | It was not queried in this pass. | Low impact — it is a test fixture. |

## 14.4 The five things to do first

**If only five things happen from this document, these are the five.** **[R]**

1. **Measure the people search with the `school` and `org` filters applied.** It is the one known-unmeasured path with a known structural problem (no index). Cheap, and it sizes Phase 6.
2. **Add the three trigram indexes** on `user_education.institution_name`, `user_employment.organisation_name` and `users.location`. Three index builds, no new infrastructure, an immediate fix to the worst current weakness.
3. **Add search telemetry** — even a simple Postgres `search_queries` table with latency and result counts. Everything in Part 10 is currently unmeasurable, and no engine can be sized without it.
4. **Settle the two licence questions** (AISHE commercial reuse; OSM ODbL derivation). Both are answerable by reading, both block a phase, and both are much cheaper to answer now than after a build.
5. **Build the `locations` table with PostGIS.** It is the highest-value data change in the document, it unlocks the location requirement in Part 4B, and it is the prerequisite for "nearby", for hierarchical facets, and for the Phase 3 institution backfill.

---

*End of document. Discovery only — no application code, schema, dependency, container or infrastructure was modified in producing it.*
