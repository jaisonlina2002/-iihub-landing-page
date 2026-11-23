# Database access roles: plan (all data stores)

Status: **plan, not built.** Written 2026-11-17. Covers PostgreSQL, MongoDB, Redis, the search engine and object storage.
Builds on `docs/architecture/system-design.md` (§3 "one schema + one role per service", §4 data ownership, migration step 4).

## 1. Where we are today

| Store | How the app signs in today | Risk |
|---|---|---|
| PostgreSQL 16 | One login, `iihub`, created by the container as **superuser**. Used by the running API *and* by migrations. All 37 tables in schema `public`. | A leaked password or an SQL injection can read every table, drop tables, read files on the host and create roles. |
| MongoDB 7 | The **root** user `iihub` (`MONGO_INITDB_ROOT_USERNAME`). One database `iihub`, one collection `notifications`. | Root on the whole server, including user management. |
| Redis 7 | One shared password (`requirepass`), the `default` user. Keys: `session:*`, `trusted:*`, `otp:*`, `oauth:*`, `rate:*`, `notif:*`, Socket.IO adapter channels. | Any holder can `FLUSHALL`, `CONFIG SET`, read every session and OTP. |
| Search (Typesense locally; Meilisearch planned) | Not used by the code yet; only on developer machines. | None today. Decide the key model before it ships. |
| Object storage | Local disk `/srv/media` on staging (dev only per AGENTS.md rule 5). | Production S3 not set up yet. |

Nothing here is a bug in the code: it is the default container setup. It is not acceptable for production.

## 2. Rules every store follows

1. **The running app never uses an admin login.** Admin (superuser/root) is break-glass only, held by two named people, every use logged.
2. **Changing the structure and using the data are different logins.** A *migrator* login changes tables and indexes and is used only by the deploy job. The *app* login reads and writes rows.
3. **Least privilege per domain, then per service.** A role can reach only the data its domain owns (system-design §4). Reaching another domain's data goes through an API, an event, or a view/function that domain grants on purpose.
4. **One login per purpose, never shared:** app, migrator, read-only (support and reports), backup.
5. **Secrets live in a secret manager**, not in `.env` files on the VM, and rotate every 90 days without downtime.
6. **Every role is tested:** a CI check proves the app login cannot drop a table, cannot read another domain, and cannot run admin commands.

## 3. The domain groups (Phase 1) and the services inside them (Phase 2)

Proposed grouping of the 13 services into the four roles Visweswaran named. **To confirm.**

| Group role | Services (system-design §2) | PostgreSQL tables today | MongoDB | Redis keys |
|---|---|---|---|---|
| `svc_core` | Identity, Profile, Organization, Administration | `users`, `user_devices`, `platform_admins`, `audit_log`, `user_education`, `user_employment`, `user_resumes`, `organizations`, `org_members`, `org_logos`, `institutions`, `institution_members`, `institution_departments`, `institution_courses`, `recognised_institutions` | none | `session:*`, `trusted:*`, `otp:*`, `oauth:*` |
| `svc_content` | Post, File/Media, Search | `posts`, `post_attachments`, `document_access_requests`, `post_applications` | none | none (search keys: §4.4) |
| `svc_engagement` | Relationship, Social Feed, Notification, Messaging | `user_connections`, `org_follows`, `org_affiliations`, `affiliation_removals`, `post_likes`, `post_comments`, `post_reshares`, `post_stats`, `account_stats`, `account_daily_stats`, `notification_rules`, `notification_rule_anchors`, `notification_preferences`, `alert_matches`, `alert_match_jobs`, `org_fanout_jobs`, `email_outbox` | `notifications` (later: messaging) | `notif:*`, Socket.IO adapter channels |
| `svc_commerce` | Wallet, Payment | `credit_ledger`, view `credit_balances` (later: payment tables) | none | none |
| shared | all | none | none | `rate:*` (rate limits: each service gets its own sub-prefix in Phase 2, e.g. `rate:core:*`) |

### Couplings that must be handled before Phase 1 (found in the code)

These are places where one domain writes or reads another domain's tables **inside one transaction** today. A plain role split would break them.

| Coupling | Today | Fix for Phase 1 |
|---|---|---|
| Publish spends a credit | The publish transaction locks the `posts` row and inserts into `credit_ledger` together. | `svc_commerce` owns a function `commerce.debit_for_publish(account, post_id)` (`SECURITY DEFINER`, fixed `search_path`), grants `EXECUTE` to `svc_content_app` only. Same atomicity, no direct table rights. Phase 2: wallet API + idempotency key. |
| Stats triggers | Triggers on `post_likes`, `post_comments`, `post_reshares`, `org_follows`, `posts` update `post_stats` / `account_stats`. A trigger runs with the caller's rights. | Make each trigger function `SECURITY DEFINER`, owned by the engagement owner role, with `SET search_path`. |
| Profile visibility mirror | Trigger on `users` (core) updates `org_affiliations.is_public` (engagement). | Same: `SECURITY DEFINER` function owned by the engagement owner. Phase 2: event `user.visibility_changed`. |
| Reads across domains | Feed, search and notifications join `users` for names and avatars; dashboards read `posts`. | `svc_core` publishes a view `core.public_profiles` (id, name, username, avatar, visibility) and grants `SELECT` on the view only. Same for `content.published_posts`. No grant on the base tables. |
| Account deletion | One transaction deletes rows in every domain. | Each domain gets `<domain>.erase_user(user_id)` (`SECURITY DEFINER`); identity calls them in order. Phase 2: `user.deleted` event, each service erases and confirms. |

## 4. Role model per store

### 4.1 PostgreSQL

Per group (`core`, `content`, `engagement`, `commerce`), and later per service:

| Role | Login | Rights | Used by |
|---|---|---|---|
| `<g>_owner` | NOLOGIN | Owns schema `<g>` and every object in it | Nobody signs in as it |
| `<g>_migrator` | LOGIN | Member of `<g>_owner`: CREATE/ALTER/DROP in `<g>` only | Deploy job (`prisma migrate deploy`) |
| `<g>_app` | LOGIN | `USAGE` on `<g>`; `SELECT, INSERT, UPDATE, DELETE` on its tables; `USAGE` on its sequences; `EXECUTE` on granted functions of other groups; `SELECT` on granted views. Set via `ALTER DEFAULT PRIVILEGES`, so new tables are covered. `NOSUPERUSER NOCREATEDB NOCREATEROLE`, `CONNECTION LIMIT`, `statement_timeout` 5 s, `idle_in_transaction_session_timeout` 10 s. | The running service |
| `ops_readonly` | LOGIN | `SELECT` on masked views only (no email, phone, DOB, IP) | Support, reports |
| `backup` | LOGIN | `pg_read_all_data` | Backup job only |
| `postgres` | LOGIN | Superuser | Break-glass only |

Also: `REVOKE ALL ON SCHEMA public FROM PUBLIC`; `REVOKE CREATE ON DATABASE`; each app role's `search_path` set to its own schema; `pg_trgm` stays (trusted extension, created by the owner). PgBouncer: one pool per app role, so one busy domain cannot use up all connections. `log_connections` on, `pgaudit` for DDL and role changes.

### 4.2 MongoDB

| User | Database | Roles | Used by |
|---|---|---|---|
| `engagement_app` (Phase 2: `notification_app`, `messaging_app`) | `iihub_engagement` (Phase 2: `iihub_notification`, `iihub_messaging`) | `readWrite` on its own database only (covers `createIndex` at start-up) | The running service |
| `ops_readonly` | each app database | `read` | Support |
| `backup` | all | `backup` | Backup job |
| root | `admin` | `root` | Break-glass only |

Also: SCRAM-SHA-256 only; TLS between services and Mongo in production; the API stops using root (today's `MONGO_USER` becomes the app user).

### 4.3 Redis (ACL users, Redis 7)

| User | Keys (`~`) and channels (`&`) | Commands |
|---|---|---|
| `core_app` | `~session:* ~trusted:* ~otp:* ~oauth:* ~rate:core:*` | `+@read +@write +@string +@hash +@keyspace -@dangerous` |
| `engagement_app` | `~notif:* ~rate:engagement:*`, `&socket.io*` | same, plus `+@pubsub` for the Socket.IO adapter |
| `content_app`, `commerce_app` | `~rate:<g>:*` (and their caches when added) | same |
| `ops_readonly` | `~*` | `+@read -@dangerous` (no `KEYS`, use `SCAN`) |
| `default` | none | **disabled** (`user default off`) |
| `admin` | all | all; break-glass only |

`-@dangerous` removes `FLUSHALL`, `FLUSHDB`, `CONFIG`, `DEBUG`, `SHUTDOWN`, `KEYS`, `MONITOR`. ACLs live in an `aclfile`, so they survive restarts. Code change: each Redis client passes a username; every key goes through a prefix helper (already mostly true).

### 4.4 Search (Meilisearch, per the search architecture doc)

| Key | Rights | Held by |
|---|---|---|
| Master key | Everything, including creating keys | Secret manager only; never in a service |
| Indexer key | `documents.*`, `indexes.*`, `settings.*` on the search indexes | The indexer (search service worker) |
| Search key | `search` on the indexes the API may query | Search API only |
| Per-person tenant tokens (later) | Search with a filter (e.g. hide private profiles) signed by the search key | Created per request |

Typesense on developer machines follows the same split (admin key, scoped search-only key) if it is kept.

### 4.5 Object storage (S3, production)

One bucket prefix per owner (`media/attachments/`, `media/avatars/`, later `messaging/`); an IAM role per service allowed only its prefix; uploads land in a `quarantine/` prefix that only the scanner can read; downloads only through short-lived signed URLs; no public bucket.

## 5. Phases

### Phase 0: now, while it is still one backend (about 2-3 days, staging first)

Biggest risk reduction for the least work. **No schema split yet.**

| Store | Change |
|---|---|
| PostgreSQL | Create `iihub_owner` (NOLOGIN), `iihub_migrator`, `iihub_app`, `ops_readonly`, `backup`. `REASSIGN OWNED BY iihub TO iihub_owner`. Grants + default privileges for `iihub_app`. The API uses `iihub_app`; the deploy job runs migrations as `iihub_migrator` (second URL, e.g. `MIGRATION_DATABASE_URL`, used only by `prisma migrate deploy`). Stats/visibility trigger functions become `SECURITY DEFINER` now (needed anyway). The superuser password goes to the secret manager and leaves `.env`. |
| MongoDB | Create `iihub_app` with `readWrite` on `iihub`; the API stops using root. |
| Redis | `aclfile` with `iihub_app` (all current prefixes, `-@dangerous`, `+@pubsub`), `ops_readonly`; disable `default`; the API passes `REDIS_USERNAME`. |
| CI/tests | Test databases are created with the same roles; a role test proves the app login cannot `DROP TABLE`, `CREATE ROLE`, `FLUSHALL` or read outside its grants. |

Order: local → staging (with a rollback: keep the old login disabled, not dropped, for one week) → production.

### Phase 1: domain schemas and the four group roles (with system-design migration step 4)

1. Fix the five couplings in §3 (functions, `SECURITY DEFINER` triggers, views) while still in one schema.
2. Create schemas `core`, `content`, `engagement`, `commerce` and their roles (§4.1).
3. Move tables with `ALTER TABLE ... SET SCHEMA` (instant, no copy), one group per release, `commerce` first (smallest, most sensitive).
4. Prisma `multiSchema` (or one Prisma schema per group); each app role's `search_path` set.
5. Mongo: rename database `iihub` to `iihub_engagement` via a copy with a short dual-read window, or keep the name and only switch the user.
6. Redis: per-group ACL users and `rate:<g>:*` prefixes.

### Phase 2: per service, as each service is extracted

Each extracted service gets its own schema, roles, PgBouncer pool, Mongo database (notification, messaging), Redis ACL user, search key and S3 role. Cross-service calls become APIs and NATS events; the Phase 1 functions and views are replaced one by one.

## 6. Secrets and rotation

- Store: Google Secret Manager on GCP (staging now); Kubernetes secrets fed from it in production.
- Rotation every 90 days with no downtime: PostgreSQL uses two app logins (`<g>_app_a`, `<g>_app_b`) and flips between them; Mongo and Redis keep the old and new password together for one deploy, then drop the old one.
- Break-glass: two named holders; using it writes an `audit_log` row and a message to the team channel.

## 7. How we prove it works

- A role test suite per store (runs in CI): allowed actions pass, forbidden ones fail with a permission error.
- A grant snapshot (`\dp`, `\du`, Mongo `usersInfo`, Redis `ACL LIST`) checked into the repo; CI fails when a grant changes without the snapshot.
- Load check after Phase 0: no change in p95 latency (the role split adds no runtime cost; PgBouncer pools are sized per role).

## 8. Risks

| Risk | Mitigation |
|---|---|
| A missed grant breaks a page in production | Staging first; the role test suite covers every route's queries; the old login is kept disabled for a week as rollback. |
| `SECURITY DEFINER` functions become a hole | Fixed `search_path`, owned by a NOLOGIN owner, `EXECUTE` granted to one role, reviewed like code. |
| Migrations that need a superuser (extensions) | `pg_trgm` and other trusted extensions are created by the owner; anything else is a reviewed one-off by the break-glass holder. |
| Team friction from cross-domain rules | The views and functions in §3 are agreed before Phase 1 starts, not discovered during it. |

## 9. Decisions needed

1. Confirm the four groups and the table mapping in §3.
2. Go-ahead for Phase 0 on staging.
3. Secret manager: Google Secret Manager (recommended on GCP) or another.
4. The two break-glass holders.
5. Whether Phase 1 waits for system-design migration step 4 or starts with `commerce` alone.
