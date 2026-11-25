# Engineering baseline — building for 100,000+ users

**Status:** standing requirement, set 2 Nov 2026.
**Applies to:** every change in this repo, from now on, not just Sprint 5.

> The platform is being built for **more than 1 lakh (100,000+) users**. Every
> design decision, query, index, endpoint and piece of infrastructure must hold
> at that size. "It works on my machine with 15 posts" is not evidence.

This document records the planning envelope, what already holds at that size,
what does not, and the rules to apply to new work. It is deliberately concrete:
each gap names the file and line so it can be fixed without re-investigating.

---

## 1. The planning envelope

Not a forecast — a set of numbers we design against. If a change cannot hold
these numbers, it is not done.

| Dimension | Planning number | Basis |
|---|---|---|
| Registered users | 100,000+ | stated requirement |
| DAU | 30,000 (30%) | student + early-career audience |
| Peak concurrent users | 3,000 (10% of DAU) | evening peak, exam season |
| API requests at peak | 150–250 req/s | ~1 request per user per 30 s + bursts |
| Feed reads at peak | ~100 req/s | dominant read path |
| New published posts / day | 3,000–5,000 | 10–15% of DAU |
| Attachment uploads / day | 6,000–10,000 (5–15 GB) | ~2 files/post, 1.5 MB average |
| Media stored / year | 2–5 TB | decides object storage + CDN |
| Audit rows / day | 1–2 M | one row per token refresh per active session |
| Sessions live at peak | ~3,000 | 1 h idle, 7 d absolute |

Consequences that follow directly from the table:

- **Media cannot live on a container's disk.** 2–5 TB/year and N API replicas
  means a file uploaded to replica A is a 404 on replica B, and every redeploy
  wipes it.
- **No endpoint may scan a whole table.** A 3 ms seq scan today is a 3 s scan at
  1 M rows.
- **Nothing that calls a third party may sit in a request the user is waiting
  on.** At 100 req/s, a 2 s CPaaS call is a thread and a timeout.
- **A single Postgres box with `max_connections = 100` is the ceiling**, not the
  app's CPU.

---

## 2. What already holds at this size

Recorded so future work does not "fix" what is correct.

| Area | Why it scales |
|---|---|
| **Stateless API + Redis sessions** | Auth state is in Redis (`session:<userId>` hash), not in process memory, so the API can run as N replicas behind a load balancer with no sticky sessions. |
| **Bounded list sizes** | `FEED_MAX_LIMIT = 50`, `LIST_MAX`, `HISTORY_MAX` — a client cannot ask for the whole table. |
| **Keyset-friendly ordering** | Feed orders by `published_at DESC, id DESC`; a total order is already defined, so keyset pagination is a drop-in change. |
| **Publish is concurrency-safe** | `posts.service.ts:190–237`: `SELECT … FOR UPDATE` on the post row + `pg_advisory_xact_lock` on the account + ledger write in the **same transaction**, and a repeat publish returns `charged: false` instead of double-spending. This is the pattern every money path must copy. |
| **Engagement indexes are right** | `post_likes` / `post_reshares` use `@@id([postId, userId])`, `post_comments` has `@@index([postId, createdAt])` — per-page `groupBy` by `postId` is index-backed. |
| **Deny-by-default reads** | One `canViewPublished()` function, uniform 404s, no account ids in responses. |
| **Pool size is configurable** | `DB_POOL_SIZE` (default 10) in `prisma.service.ts`, so connection pressure can be tuned per environment. |
| **Per-user keys where it matters** | Sessions, trusted devices and OTPs are all keyed by user/identifier, not by shared buckets. |

---

## 3. Gaps, ordered by what breaks first

### P0 — blocks horizontal scaling (fix before any multi-replica deploy)

**P0-1. Attachments are written to the container's local disk — accepted for
staging, blocked for go-live.** *(Decision: 2 Nov 2026 — local disk is
staging-only; live moves to a cloud storage provider.)*
`post-attachments.service.ts:118` → `storage/local-object-storage.ts`, root from
`POST_ATTACHMENTS_DIR` (`storage/storage.module.ts:29`; `MEDIA_ROOT` was never
read by the code, so the disk was mounted but unused until the env var was
aligned), backed in staging by the
dedicated media disk `/srv/media:/app/media` (`infra/server/old-gcp-vm/docker-compose.staging.yml`) so
uploads survive a redeploy and cannot fill the boot disk. `AWS_S3_BUCKET` /
`AWS_ACCESS_KEY_ID` already exist in `.env.example` but nothing reads them.

*Why staging is fine:* one API replica, a persistent volume, test data only.
*Why it is a go-live blocker:* two replicas → an upload served by replica A is a
404 on replica B; a lost VM takes every file with it; 2–5 TB/year cannot sit on
one attached disk behind no CDN.
*Constraints this decision imposes until it changes:* keep staging at **one API
replica**; do not treat staging as a media backup; keep all access going through
the `ObjectStorage` interface so the swap is a new provider, not a rewrite.

*Go-live gate (must all be true before production traffic):*
1. an S3-compatible provider is chosen and `ObjectStorage` has a real
   implementation behind the same interface;
2. uploaded bytes are served through short-lived presigned URLs behind a CDN,
   not proxied through the API container;
3. a lifecycle rule expires `quarantine/` objects after N days;
4. the API is allowed to run more than one replica, proven by uploading on one
   and downloading on another;
5. `POST_ATTACHMENTS_DIR` points at the production object storage provider and no staging-style local-disk default can silently take over.

**P0-2. Third-party calls run inline in the user's request.**
`otp.service.ts:71` awaits `provider.sendEmail(...)` before the login response,
and `post-attachments.service.ts:126` awaits the malware scan before upload
returns. There is no queue anywhere in the service (`package.json` has no
BullMQ / queue dependency).

*Breaks how:* a slow CPaaS turns into slow logins at exactly the moment traffic
is highest; a CPaaS 5xx turns into "I can't sign in", not "the email is late".
The scan does the same to uploads.
*Fix:* one BullMQ (or equivalent) queue on the existing Redis, with retry +
backoff + dead-letter; the request writes the Redis state and enqueues, and the
worker delivers. Keep the OTP code's TTL authoritative in Redis, not in the
queue.

**P0-3. No connection pooler; pool is 10 per instance.**
`prisma.service.ts` (`max: DB_POOL_SIZE ?? 10`), plain `DATABASE_URL` straight
to `postgres:5432` (`infra/server/old-gcp-vm/docker-compose.staging.yml:109`), Postgres
`max_connections = 100`, and no PgBouncer in either compose file.

*Breaks how:* 10 API replicas × 10 connections = the whole server budget before
any migration, worker or admin session. Replica count becomes coupled to
Postgres, which defeats the point of a stateless API.
*Fix:* PgBouncer in transaction mode in front of Postgres; keep a small direct
pool only for migrations; alert on `pg_stat_activity` saturation.

**P0-4. Rate limiting is per IP only — and a college is one IP.**
`rate-limit.constants.ts`: `GLOBAL` 120 requests / 60 s, keyed by client IP
(`trust proxy` = 1 hop).

*Breaks how:* one campus NAT with 800 students behind it shares 120 req/min.
The platform would look broken for an entire college at 09:00. This is the most
likely real outage at 100k users, and it is not a database problem.
*Fix:* dual buckets — per-user (by `sub`) for authenticated routes, per-IP only
for unauthenticated ones; raise the IP floor and add a coarse per-ASIN/campus
bucket. Keep login/OTP/registration limits as they are.

### P1 — degrades as the tables grow

**P1-1. The default feed had no usable index — ✅ fixed 2 Nov 2026.**
`feed.service.ts:164–181` filters `status = 'published' AND deleted_at IS NULL`
and orders by `published_at DESC, id DESC`. The table already had partial
indexes for the drafts list (`(account_type, account_id, status, updated_at)`)
and for the **type/domain-filtered** feed (`(post_type, published_at)`), but
nothing that could serve the feed a user actually lands on: no filter at all.
The plan was a sequential scan plus a full sort of every published row.

Fixed by `migrations/20261102120000_feed_published_index`:

```sql
CREATE INDEX "posts_feed_published_idx" ON "posts" ("published_at" DESC, "id" DESC)
  WHERE "status" = 'published' AND "deleted_at" IS NULL;
```

Partial, so it only indexes rows the feed can return; column order and
direction match the query exactly, so there is no sort node; and it is already
shaped for keyset pagination. **Not yet applied anywhere** — Docker was not
running locally, so it ships with the next deploy.

Correction to an earlier note in this document: `schema.prisma` shows only two
`@@index` lines, but the real indexes are created in raw SQL migrations, some of
them partial. Read the migration history, not the schema file, when judging what
the database actually has.

Measured on a scratch copy of the table with 1,000,000 rows (400k of them not
visible to the feed, same ratio as production):

| Query | Plan before | Time before | Plan after | Time after |
|---|---|---|---|---|
| Feed page 1 (no filter) | parallel seq scan + top-N sort | **102.7 ms** | index-only scan, no sort | **0.054 ms** |
| Deep page (`OFFSET 200000`) | — | — | index-only scan, 200k rows walked | 39.5 ms |
| Type-filtered feed | — | — | index scan + filter | 0.09 ms |

That is ~1,900× on the default screen, and the index costs **33 MB per 1M
posts** — the partial predicate keeps drafts and deleted rows out of it.

The deep-page row is the reason P1-2 still matters: the index makes `OFFSET`
survivable, not fast, because Postgres must still walk and discard every skipped
entry. Keyset pagination is the fix, and this index is already shaped for it.

Applied and verified locally on `iihub_local` (migration recorded, all 20
migrations clean, 215 post-module tests green). Not yet on staging — it ships
with the next deploy.

**P1-2. Offset pagination + a `count(*)` on every page.**
`feed.service.ts:168` (`skip`) and `:181` (`count`). Deep offsets get linearly
slower, and `count(*)` over a filtered feed is a full index walk per request.

*Fix:* keyset cursor — `WHERE (published_at, id) < (:cursorPublishedAt, :cursorId)`
with `limit + 1` to compute `hasMore`. Return `total` only from the cached
counts endpoint; the list does not need an exact total on every page.

**P1-3. Feed counts aggregate the whole table on every page load.**
`feed.service.ts:126–127` — `groupBy` over all published posts, called by
`GET /api/feed/counts` on each feed render.

*Fix:* cache the group result in Redis (30–60 s TTL) keyed by filter set, and
refresh it on publish; or maintain incrementing counters. A pill badge may be a
minute stale; it may not cost a full aggregate per page view.

**P1-4. Balance is a view that sums the account's entire ledger — inside the publish transaction.**
`migrations/20261026100000_post_module/migration.sql:184`:

```sql
CREATE VIEW "credit_balances" AS
  SELECT account_type, account_id, sum(amount)::integer AS balance
  FROM credit_ledger GROUP BY account_type, account_id;
```

The `(account_type, account_id, created_at)` index makes this an index range
scan for one account, so it is acceptable today. It is still O(ledger rows of
that account) taken while holding the advisory lock in the publish path, so the
heaviest accounts — the institutions and orgs that publish most — get the
slowest publishes, and it gets worse every month.

*Fix:* a real `credit_balances` row updated in the same transaction as the
ledger insert (insert-only ledger stays the source of truth; the row is a
maintained cache), with a reconciliation job that recomputes from the ledger and
alerts on drift. Never let the cached row be the only record.

**P1-5. `audit_log` grows without bound and has no index for its main read.**
Indexes are `(entity_id, timestamp)` and `(session_id, timestamp)`; nothing on
`actor_id`. Yet "what happened on my account" filters by `actor_id`
(`auth.controller.ts:297` writes `action: 'refresh'` — one row per token
refresh, i.e. one per active session every 30 minutes).

*Effect:* ~1–2 M rows/day; the per-user audit read is a seq scan; the table is
the largest object in the database within a year.
*Fix:* `CREATE INDEX audit_log_actor_idx ON audit_log (actor_id, timestamp DESC);`
then monthly `PARTITION BY RANGE (timestamp)` with a retention policy. Decide
deliberately whether a successful `refresh` is an audit event or a metric —
logging every one is a lot of writes for little forensic value.

### P2 — operational and platform risk

| Gap | Detail | Fix |
|---|---|---|
| Single Postgres, no replica | every feed read, wallet read and audit write hits the primary | streaming replica for read-heavy routes; point `DATABASE_URL` reads at it via Prisma read replicas |
| Single Redis, mixed workloads | sessions + rate limits + OTP + trusted devices share one instance with no configured `maxmemory-policy` | pin `noeviction` (evicting sessions = mass logout), enable AOF, and put any future cache in a **separate** instance with `allkeys-lru` |
| No security headers | live check on staging: no HSTS, CSP, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`; `X-Powered-By` exposed on both hosts | `header` blocks in `Caddyfile` per host; HSTS first — it is what stops cookie theft on the first request |
| No moderation / takedown | any published post is visible to all members with no report or hide path | report → hide → review queue; a financial platform cannot have untakedown-able user content |
| Top-up idempotency | Razorpay keys exist; when the webhook lands it must be idempotent | unique key on the gateway payment id, insert-ledger-first, replay-safe handler |
| No step-up re-auth | a 1-hour-old session can spend credits and publish | require password or OTP for money actions and email/password changes |

---

## 4. Rules for every change

A PR is not ready until all of these are true.

1. **Reads are bounded.** Every list route has a hard `limit` cap and a stable
   total order. No route returns an unbounded array, ever.
2. **New query ⇒ new index.** Any new `WHERE` / `ORDER BY` combination on a
   table expected to pass 100k rows ships with the index in the same migration.
   Partial and composite indexes are preferred to many single-column ones.
3. **No `count(*)` on a hot path.** Use a cached count, an approximate count, or
   drop it from the response.
4. **No third-party call in a request the user is waiting on.** Email, SMS,
   scans, push, webhooks-out and exports go through the queue.
5. **No bytes on local disk.** Uploads go to object storage through the
   `ObjectStorage` interface; the local implementation exists for dev only.
6. **Money paths are transactional and idempotent.** Row lock or advisory lock,
   ledger insert and balance update in one transaction, replay returns the first
   result instead of charging twice. Copy `posts.service.ts:190–237`.
7. **Pagination is keyset, not offset,** for anything ordered by time.
8. **New endpoints get a rate-limit bucket** — per-user for authenticated,
   per-IP for anonymous — and are added to the route audit.
9. **New secrets/config are documented** in `.env.example` in the same commit.
10. **Verify at scale, not at demo size.** Performance claims need
    `EXPLAIN (ANALYZE, BUFFERS)` on ≥ 1 M seeded rows, or a note saying it was
    not done.
11. **Indexes are added by hand-written migration + `prisma migrate deploy`.**
    Prisma cannot express a partial index or the `credit_balances` view, so the
    migrations are the source of truth. **Never run `prisma migrate dev` against
    a database that matters** — it diffs against `schema.prisma`, sees those
    objects as drift, and will generate a migration that drops them.

---

## 5. How to check a suspect query

```sql
-- seed to realistic size first (>= 1M posts, >= 5M likes)
EXPLAIN (ANALYZE, BUFFERS) <the exact query>;

-- what is actually slow right now
SELECT query, calls, mean_exec_time, rows
FROM pg_stat_statements ORDER BY mean_exec_time * calls DESC LIMIT 20;
```

A plan that says `Seq Scan` on `posts`, `audit_log`, `credit_ledger`,
`post_likes` or `post_comments` is a bug at this scale, even if it returns in
2 ms on the dev database.

---

## 6. Remediation plan

Ordered by "what breaks first", not by what is most interesting to build. Each
phase is shippable on its own.

**Phase 0 — done (2 Nov 2026).** Feed index. No code change, one migration,
~1,900× on the hottest query.

**Phase 1 — before the API runs more than one replica.** These four are the
gate on horizontal scaling; none of them can be fixed later without an outage.

| Item | Size | Why it is in this phase |
|---|---|---|
| Per-user rate-limit buckets (P0-4) | small | one guard; prevents a whole campus being locked out at 09:00 |
| Object storage behind `ObjectStorage` (P0-1) | medium | without it, replica 2 is unreachable for every upload made on replica 1 |
| Job queue for email/SMS/scan (P0-2) | medium | a CPaaS incident must degrade email, not login |
| PgBouncer (P0-3) | small (ops) | replica count must stop being coupled to Postgres connections |

**Phase 2 — as the tables grow.** Do these before the first million posts, or
they become migrations with downtime.

| Item | Size | Trigger |
|---|---|---|
| Keyset pagination for the feed (P1-2) | small | when `OFFSET` appears in slow-query logs |
| Cached feed counts (P1-3) | small | when `/api/feed/counts` exceeds ~50 ms |
| `audit_log (actor_id, timestamp DESC)` + partitioning (P1-5) | medium | before ~100 M rows |
| Maintained `credit_balances` row (P1-4) | medium | when heavy accounts publish in >100 ms |

**Phase 3 — financial posture.** Not throughput, but the things a platform
holding money is expected to have. Ordered by value per effort.

1. HSTS + CSP + `X-Content-Type-Options` + `X-Frame-Options` + `Referrer-Policy`
   in `Caddyfile`, and drop `X-Powered-By`. HSTS is the one that stops cookie
   theft on the first request.
2. Step-up re-auth for spending credits, top-up, and changing email/password.
3. Trusted-device lifetime 30 d → 7 d.
4. New-device sign-in email with "this wasn't me → sign out everywhere".
5. Active sessions screen (`revokeAll` already exists, it has no UI).
6. Report / hide / takedown for published posts — today there is no path to
   remove someone else's post.
7. Idempotency keys on the top-up webhook before Razorpay goes live.

---

## 7. Deliberately not needed yet

Recorded so nobody adds infrastructure for its own sake before the numbers
justify it: sharding, a separate search cluster (Typesense is already wired but
unused), Kafka, a multi-region setup, a separate read model for the feed, and
microservice decomposition beyond the current `identity-access` + `web` split.
Each has a trigger — revisit when a single Postgres primary, one PgBouncer and
one Redis replica stop holding the envelope in §1.

---

## 8. Measured evidence: notifications, alerts, post search (10 Nov 2026)

Database `iihub_scale`: 100k users, 1M posts, 1M notifications, 4M likes, 800k
comments, 200k reshares, 200k alert rules (`prisma/scale-seed.sql`), Postgres 16
in Docker, `shared_buffers` 128 MB, one developer machine. Timings are
`EXPLAIN (ANALYZE, BUFFERS)` execution times; cold-cache runs are marked.

### 8.1 Query plans

| Query | Execution | Notes |
|---|---|---|
| Notification list (keyset) | 3.6 ms | index-backed |
| Unread count (capped) | 2.2 ms | |
| Mark all read | 18 ms | |
| Email digest selection | 3.6 ms | |
| Email outbox claim (`SKIP LOCKED`) | 16.8 ms | |
| Alert-job claim | 5.2 ms | |
| People suggestions | 2.4 ms | |
| People search | 15 ms | trigram |
| **Post title search, before** | 1.2 ms – **61 s** | depends on the term; see below |
| **Post title search, after** | 2.5 – 31 ms (step 1) | see below |

### 8.2 Post title search

**Cause.** `lower(title) LIKE '%term%'` ordered by `published_at DESC LIMIT 21` leaves the
planner two bad choices it cannot tell apart: for a rare term it estimates 200,000 matches,
walks `posts_feed_published_idx` and reads the heap for up to 1M rows (measured 61 s, and
26.5 s / 12.3 s on later cold runs); for a common term it takes the trigram bitmap and sorts
hundreds of thousands of rows (2–15 s). Terms under three characters have no trigrams, so the
GIN index is scanned end to end (2.3 s warm).

**Fix** (`people/search.service.ts`, migration `20261110100000_post_title_search_window`):

1. Terms under 3 characters match no posts (people and organisation search keep the 2-character minimum).
2. Step 1 reads the newest 20,000 published posts from the new index
   `posts_search_recent_title_idx (published_at DESC, id DESC) INCLUDE (title)`; index-only,
   0 heap fetches, 56 MB, stops at the page size. A common term fills the page here.
3. Step 2, only if step 1 returned fewer than a page: the trigram index
   (`posts_search_title_trgm_idx`) in a `MATERIALIZED` CTE so the planner cannot pick the feed walk.

| Term | Original query | Step 1 (new, always runs) | Step 2 (fallback only) |
|---|---|---|---|
| `zqx` (no match) | 12,314 ms (cold) | 31.7 ms | 513 ms (cold; 4.5 ms warm) |
| `post 40006` (rare) | 292 ms | 13.7 ms | 32.7 ms |
| `ost 4` (11% of rows) | 14 ms | 24.2 ms | not reached (page filled) |
| `post` (all rows) | 1.2 ms | 2.5 ms | not reached |
| `zq` (2 chars) | 26,507 ms | not run (rejected) | not run |

Worst remaining case: a term that is rare in the newest 20k but matches tens of thousands of
older posts goes to step 2 and costs a heap fetch per match (seconds). Not measured further; no
real data to tune the window against. Step 2 is exhaustive, so results are always exact. The
cost is one more 56 MB index to maintain on every published-post write. Applied to
`iihub_scale` and `iihub_test` with `prisma migrate deploy`; `iihub_local` receives it at the next
`migrate:deploy` (not run by this work). `people.integration.spec.ts` passes (10/10).

### 8.3 Fan-out load test (`fanout-load.integration.spec.ts`, `iihub_scale`, Redis and push stubbed)

| Stage | Result |
|---|---|
| Fixtures, original (one Prisma call per user) | did not finish in the 5 min budget (~12 min for 50k) |
| Fixtures, now (bulk SQL) | 50k users 3.1 s; +50k follows 14.6 s; 10k users+rules+anchors 7.1 s |
| Org post, 50k followers | queued as 1 `org_fanout_jobs` row; **5,000 written in 7.7 s (~646/s)**, stopped by the per-post ceiling (`ORG_FANOUT_MAX_PER_POST`, default 5,000), warning logged, job `done` |
| Alert match, 10k rules | **5,000 recorded in 128.2 s (~39/s)**, stopped by `ALERT_MATCH_MAX_PER_POST` (default 5,000) |
| Re-run of the fan-out | wrote no further rows: the row count stayed at 5,000 and the job stayed `done` (unique `event_id`, so a replay is skipped) |

What this proves: publish only enqueues a durable job; work is chunked (2,000 per claim,
cursor persisted); the ceiling bounds one post; replays do not duplicate (event id for
notifications, unique `(rule_id, post_id)` for matches).

Measured on 2026-11-10 with the **real** `NotificationsService` (the spec used to stub it,
which timed only the loop and not the writes). Redis and the socket push stay stubbed, so
these figures cover the database work only.

What it still does **not** prove:

- **The alert-match path is still one row at a time.** `AlertMatcherService` calls
  `notifications.write` per match, so it keeps the old shape (~39/s measured here, but that is
  a faster machine than the 15–27/s recorded before). Only the org fan-out path was batched;
  the alert matcher would need the same `writeMany` treatment to reach the same throughput.
- **The ceiling truncates.** 5,000 is still the cap, so an organisation with more than 5,000
  followers still has the rest silently truncated. At ~646/s a 50k-follower post would now
  take ~80 s instead of ~80 min, so the ceiling is a policy question rather than a
  performance wall - but it has not been lifted.
- The spec's idempotency step for the 10k-rule match is still not exercised at full size; it
  resumes with the next unmatched rules rather than returning 0, which took more than 10 min
  when last run.

### 8.4 Fifty concurrent notification sockets (`socket-load.integration.spec.ts`, real gateway, real Redis adapter)

M2-6-03B. The gateway runs for real - the Redis adapter, the session check on the handshake, the private
`notif:<userId>` rooms - and every socket signs in as its own person, so a delivery to the wrong room would
show up as a crossed event rather than a quiet success.

| Measurement | Result |
|---|---|
| Sockets opened | **50 of 50 connected**, each in its own room |
| Soak | **180 s** with an application heartbeat every 5 s (Socket.IO pings on its own as well) |
| Events sent | one per person, 50 in total |
| Events received | **50 of 50** - **0 missed, 0 delivered twice** |
| Dropped connections | **0**; connect errors: **0**; all 50 still connected after the soak |
| Memory | no growth: heap -41 MB, RSS -563 MB over the run (garbage collected, not accumulated) |

Run it with `RUN_SOCKET_LOAD_TEST=1 SOCKET_SOAK_MS=180000 npx jest
src/notifications/socket-load.integration.spec.ts`; the default soak is 60 s. It needs `socket.io-client`,
added as a dev dependency. It is opt-in, like the fan-out load test above: it opens fifty sockets and creates
fifty people, which is a lot to ask of the database the other suites share, so it does not run in CI by
default.

What this proves: fifty browsers can hold a socket at once through the real gateway, the rooms stay
separate (no crossed deliveries), the heartbeat keeps a quiet connection alive, and nothing is dropped or
duplicated while the sockets are up.

What it does **not** prove:

- **One machine, one API process.** The Redis adapter is what lets several API replicas share the rooms
  (M2-6-03 item 4); the load here is 50 sockets on one process, so the adapter is exercised but not
  proven across replicas. A run with two API processes behind the proxy would be the next step.
- **Staging through the proxy.** This is a local run; M2-6-03C (the WebSocket upgrade through the staging
  Caddy, and a live push seen in a browser) is still open.
- **The polling fallback.** The 15 s poll while the socket is down (M2-6-03 item 3) is not part of this
  test.

### 8.5 Retention and audit matrix (from schema and code; "unknown" = not found in code)

| Table | Kept | Account deletion | Audit action |
|---|---|---|---|
| `notifications` | 60 days; 6-hourly sweep, batches of 5,000 (`notification-retention.service.ts`) | rows to or from the user hard-deleted (`account-deletion.service.ts`) | `notification_mark_all_read` (bulk read); `notification_pref_change`. Creating a notification: none |
| `notification_preferences` | until account deletion | deleted | `notification_pref_change` |
| `notification_rules` (alerts) | archived (`deleted_at`) on delete, never purged; retention of archived rules: **unknown** (no purge found) | hard-deleted | `alert_create`, `alert_update`, `alert_delete` (records `archived: true`) |
| `notification_rule_anchors` | with the rule | cascade from rule | none |
| `alert_matches` | 60 days (`MATCH_RETENTION_DAYS`), batches of 5,000 | cascade via the user's rules | none (matches are not audited) |
| `alert_match_jobs` | done/failed jobs 7 days | deleted for the user's posts | none |
| `org_fanout_jobs` | done/failed jobs 7 days | deleted where user is author | none |
| `email_outbox` | sent/failed 30 days (`OUTBOX_RETENTION_DAYS`); pending: until sent or given up, **no age limit found** | hard-deleted | none for send; preference changes audited as above |
| `event_outbox` | published/failed 7 days (`OUTBOX_RETENTION_DAYS`, libs/events); pending: until published or given up after 8 tries | hard-deleted by age (payloads hold ids, not profiles) | none |
| `processed_events` | 30 days (`PROCESSED_RETENTION_DAYS`) | holds only event ids | none |
| `post_attachments` | clean: with the post; infected and failed: 30 days after the scan, row and file (`SCANNED_RETENTION_DAYS`) | rows deleted; the orphan sweep removes the files, infected area included | `attachment_access_change`, `attachment_infected`, `attachment_scan_failed` |
| `user_resumes` | until replaced or deleted; infected and failed: 30 days after the scan (file removed at once when infected) | deleted | `resume_infected`, `resume_scan_failed` |
| `org_logos` | until replaced or deleted; infected and failed: 30 days after the scan | with the organisation | `logo_upload`, `logo_delete`, `logo_infected`, `logo_scan_failed` |
| `org_follows` | until unfollow | deleted | `org_follow`, `org_unfollow` |
| `user_connections` (incl. blocks) | until withdrawn or removed | deleted both directions | `connection_request`, `connection_withdraw`, `connection_block`, `connection_unblock` |
| `conversations` | while either person remains; requests unanswered for 14 days close (`messaging-worker.service.ts`) | deleted when no participant is left | `chat_request_accept`, `chat_request_decline` |
| `conversation_participants` | until account deletion; "clear chat" hides history for that person (`cleared_before`) | deleted | `chat_clear`, `chat_block` |
| `messages` | while the conversation exists. **Gap:** the spec's sweep that deletes messages both people cleared is not built yet | the user's **sent** messages hard-deleted (spec D4) | none per message (no text in audit); `chat_report` |
| `message_reports` | **Gap:** "1 year after closing" (spec D5) has no purge and no review screen yet | reporter / reported ids nulled; snapshot kept | `chat_report` (reason only, never text) |
| `messaging_settings` | until account deletion | deleted | `messaging_settings_change` (old and new values) |
| `audit_log` | append-only; retention period **unknown**; baseline law doc asks for at least one year | not deleted; holds `account_delete` with no name or email | `account_delete` |

Gaps: archived-alert retention, pending-email age limit, audit-log retention, and the fact that
`alert_matches` for other users that point at a deleted author's post live out their 60 days with
the post title replaced by `[deleted]`.

### 8.6 Sprint 6 reads at 1M rows (11 Nov 2026)

`iihub_scale` brought to the current schema and grown for these paths: **1,000,000 alert rules**
(2,150,000 anchors), **1,156,550 connections** (85% accepted, 10% pending, 3% declined, 2%
blocked) plus one person with 5,000 connections and 500 pending requests, **2,050,000 audit rows**
(one person with 50,000, of which 2,500 sign-ins), and **1,000,000 MongoDB notifications** over
100k people (one person with 20,000, all unread). PostgreSQL 16 and MongoDB 7 in Docker on one
developer machine. Times are `EXPLAIN (ANALYZE, BUFFERS)` / `explain('executionStats')`, warm.

| Path | Plan | Examined | Time |
|---|---|---|---|
| Connections list, person with 5,000 | bitmap OR of `(requester_id, status)` and `(addressee_id, status)`, top-N sort | 5,007 rows | 38.8 ms |
| Incoming requests (500 pending) | index scan `(addressee_id, status)` | 500 rows | 2.2 ms |
| Blocked list | index scan `(requester_id, status)` | 1 row | 0.9 ms |
| Relationship status, one pair | unique `(requester_id, addressee_id)`, both directions | 1 row | 1.0 ms |
| People search, blocked people excluded | trigram GIN on name and username; block check by index | 1,111 candidates | 33.5 ms |
| Recent sign-ins, person with 50,000 audit rows | `audit_log_actor_idx (actor_id, timestamp desc)`, actions filtered | 21 rows | 7.0 ms |
| Alert rule lookup, one page (new) | per-facet index-only scans of the primary key, `LIMIT 1000` each, union | ≤ 1,000 per facet | **3.6 ms** |
| Alert rule lookup, one page (old Prisma `distinct`) | every matching anchor fetched, sorted in memory | 1,166,670 rows | **1,745 ms** (17.9 s through Prisma) |
| Notifications, first page | `user_list` index | 21 docs | 21 ms (cold) |
| Notifications, page 50 / page 950 (keyset) | `user_list`, bounded at the cursor | 22 docs | 6 ms / 4 ms |
| Notifications, unread tab | `user_list` | 21 docs | < 1 ms |
| Unread count, capped at 100 | `COUNT_SCAN` on `user_unread` | 101 keys | < 1 ms |
| Account erasure (`actor_id`) | `actor` index | 10 docs | 2 ms |
| Mark all read, 20,000 unread | `user_unread` index, one `updateMany` | 20,000 docs | **3,026 ms** |

**Fixed by this run.**

1. *Alert rule lookup* (`alert-matcher.service.ts`, `nextRuleIds`). Prisma's `distinct` is
   applied in memory: the SQL had no `ORDER BY` and no `LIMIT`, so every page loaded every
   anchor that shared a facet with the post. For a post sharing a keyword with every rule it was
   17.9 s for the first page and 67 s for five pages (5,000 rules). Now each facet reads at most
   1,000 ids from the primary key and the union is cut to 1,000: 125 ms for the first page and
   249 ms for five, the same ids as before (checked page by page), and 79 ms for a post with 82
   rare facets. Bounded by facets × 1,000 index entries per page, whatever the number of rules.
2. *Notification keyset paging* (`notification.store.ts`, `list`). The cursor was only an
   `$or`, applied after the index walk, so page 50 read 1,022 documents (427 ms) and the cost
   grew with the page. A top-level `created_at ≤ cursor` bound now starts the index at the
   cursor: 22 documents on page 50 and on page 950. Ties at one timestamp are covered by a test.

**Not fixed, measured.** *Mark all read* updates every unread notification in the request: 3 s
for 20,000 unread, which needs ~330 notifications a day for 60 days to reach. Bounded by the
60-day expiry, but not constant. The fix is a per-person "read up to" watermark (one write; the
list and count treat older notifications as read) — a follow-up, not done here. *Connections
list* sorts a person's accepted rows (38.8 ms at 5,000); an index on
`(addressee_id, status, updated_at desc, id desc)` and its requester twin would make it a walk,
worth adding before people reach tens of thousands of connections.
