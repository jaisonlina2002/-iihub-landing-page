# I2HUB: System Design (Microservices from Day One)

| | |
|---|---|
| Date | 14 Nov 2026 |
| Status | **Approved direction, ready for implementation.** The user decided on 14 Nov 2026 to design the full microservice architecture from the start. |
| Baseline | AEMS IIHub Master Development Document rev 1.0, §6.2.3 (12 Node.js microservices), adjusted as in §2 below |
| Built on | `docs/architecture/api-gateway-microservices-discovery.md` (current-system evidence), `docs/architecture/final-repository-structure.md` (naming, README rules), `docs/search/search-platform-final-architecture.md` (search), `docs/features/direct-messaging-spec.md` (messaging), `docs/engineering-baseline.md`, `docs/legal/india-privacy-baseline.md` |
| Scale target | 10 million users, 100k+ at launch (Master doc, project memory) |
| Supersedes | `docs/engineering-baseline.md` §7: "microservice decomposition … deliberately not needed yet" no longer holds |

---

## 1. Principles

These apply to every service:

1. **One service owns each piece of data.**
   - Nobody else writes its tables (Master doc §6.3.9).
   - Other services read it through the owner's API or through events.
2. **Every service is deployable on its own.** Each has its own image, pipeline, scaling, and health and readiness checks.
3. **Authorisation stays in the service.**
   - The gateway authenticates.
   - Each service decides what a caller may do with a resource.
4. **Synchronous calls only when the caller needs the answer now.** Everything else is an event from a transactional outbox.
5. **Money is transactional and idempotent inside one service.**
   - Wallet and tokens live together.
   - Every debit or credit carries an idempotency key (AGENTS.md rule 6).
6. **Public API paths do not change.**
   - The gateway maps today's paths to the new services.
   - New paths are added as aliases only.
7. **Indian privacy law applies in every service.**
   - Every table has a retention rule.
   - `account.deleted` reaches every service.
   - Consent changes write an audit row (`docs/legal/india-privacy-baseline.md`).
8. **Built for the scale envelope in `docs/engineering-baseline.md`:**
   - bounded reads and keyset pagination;
   - an index with every new query;
   - no third-party call inside a user request.

---

## 2. The services

### 2.1 Changes to the Master doc's 12

| Master doc | This design | Reason |
|---|---|---|
| Wallet Service + Token Service | **Wallet Service** (wallet + tokens) | The doc's own data model (§7.3.9) points the token ledger at the wallet. A token debit and the wallet balance must change in one transaction. Splitting them would put money across a network call. |
| Relationship Service (individual↔organisation) | **Relationship Service** (individual↔organisation **and** person↔person) | The doc's §7.3.10 Networking (connections, follows) has no service. Block rules decide visibility everywhere, so they belong with the rest of the graph. |
| *(search as infrastructure only)* | **Search Service** | The search architecture doc decided on Meilisearch, with an indexer and Postgres re-checking every result. That needs its own owner. |
| *(chat as MongoDB data only)* | **Messaging Service** | The doc's roadmap includes direct messages and group chat; the master plan names a Collab-Service. |
| *(AI Inference Engine as external)* | **AI Service, reserved** | The resume analyser and career chatbot (Master doc §3). No code until the feature is approved. |

### 2.2 Final list: 13 services + 1 reserved

| # | Service | Folder | Owns (responsibility) |
|---|---|---|---|
| 1 | **Identity & Access** | `backend/apps/identity-service` | Sign-up, sign-in (password, Google, GitHub), OTP, sessions, devices, permissions, token issuing (JWKS), account settings, account-deletion orchestration |
| 2 | **Profile & Persona** | `backend/apps/profile-service` | Individual profile, personas, education, employment, certifications, resume parsing, profile privacy, public profile view |
| 3 | **Organization** | `backend/apps/organization-service` | Organisation and institution pages, workspace, verification requests, org dashboard and stats, recognised-organisation dataset |
| 4 | **Relationship** | `backend/apps/relationship-service` | Connections, invitations, follows (people and orgs), blocks, suggestions, org-people (who works or studies where) |
| 5 | **Post** | `backend/apps/post-service` | The 15 Universal Post types, drafts, publish, edit and delete, attachment links, type workflows (job applications, hackathon registrations and submissions, event registrations, resource bookings) |
| 6 | **Social Feed** | `backend/apps/feed-service` | Feed, likes, comments and replies, reshares, post stats, activity |
| 7 | **Wallet** | `backend/apps/wallet-service` | Wallet balance, token ledger, token prices, earning and spending, signup tokens, withdrawals |
| 8 | **Payment** | `backend/apps/payment-service` | Razorpay orders, webhooks, refunds, UPI and payment records |
| 9 | **Notification** | `backend/apps/notification-service` | In-app inbox, unread count, preferences, the live connection (Socket.IO), email (outbox, templates, digest), custom alerts, org-post fan-out |
| 10 | **File/Media** | `backend/apps/media-service` | Upload, type and size checks, malware scan, object storage, signed download links |
| 11 | **Administration** | `backend/apps/admin-service` | Platform admin sign-in, organisation verification decisions, moderation, platform controls, audit search |
| 12 | **Search** | `backend/apps/search-service` | Search API, Meilisearch indexes, indexer, institution, location and skill directories |
| 13 | **Messaging** | `backend/apps/messaging-service` | Direct messages, project team chat (Collab), group chat, read receipts |
| (14) | **AI**, reserved | none until approved | Resume analyser, career chatbot |

---

## 3. System architecture

```text
             Browser (web)            Mobile app (React Native, planned)
                  │                              │
          Cloudflare: WAF / CDN / DDoS (recommended, audit finding F7)
                  │
     ┌────────────┴─────────────────────────────────────────────┐
     │ Edge: Caddy (TLS)  →  API Gateway: Kong OSS (DB-less)     │
     │ routing · JWT pre-check · per-route limits · request IDs  │
     │ WebSocket proxy · CORS · size limits                       │
     └──┬───────┬───────┬───────┬───────┬───────┬───────┬──────┘
        │       │       │       │       │       │       │      … one upstream per service
   identity  profile  org   relationship post   feed  wallet  payment  notification  media  admin  search  messaging
        │       │       │       │       │       │       │      │        │           │      │      │        │
        └───────┴───────┴───────┴── Event bus: NATS JetStream (events from each service's outbox) ──┴────────┘
        │
   PostgreSQL 16 cluster: one schema + one role per service (PgBouncer in front)
   MongoDB replica set: notification, messaging, system logs
   Redis (Sentinel/cluster): sessions, OTP, rate limits, cache, Socket.IO adapter
   Meilisearch: search indexes (rebuildable)
   Object storage (S3-compatible) + CloudFront/CDN: files
   Observability: OpenTelemetry → Prometheus, Tempo, Loki, Grafana; Sentry/GlitchTip
```

### 3.1 Technology choices

| Concern | Choice | Why |
|---|---|---|
| Service framework | NestJS (current), Node.js 24 LTS | Already in use; Master doc says Node.js microservices |
| Repository | **One monorepo**, Nest monorepo mode (`backend/apps/*`, `backend/libs/*`) | A small team shares libraries, versions and CI templates; each app still builds its own image |
| Edge | Caddy | Already terminates TLS on staging; automatic certificates |
| API gateway | **Kong** (Master doc §6.2.2; decided 14 Nov 2026, paid accepted): **the free gateway first, Kong Enterprise when outside developers or partner apps need a portal and quotas** | At average load (engineering-baseline envelope, ~200M requests/month) the options cost about the same per year: Kong free ~$23k–$33k, Kong Enterprise ~$33k–$73k, NGINX Plus ~$28k–$60k (servers + licence + the engineering we would have to build). Kong brings API keys, quotas, developer portal, analytics and team permissions; NGINX Plus would need them built. **Never use pay-per-request Konnect** (~$99k/yr at this load). Keep routes in declarative config so the move to Enterprise changes nothing. Check first that Kong's free images are still published (reports say they stopped after 3.9.1). Comparison and costs: `Downloads/I2HUB API and Restructure Plan`, page 5. |
| Sync calls | REST (JSON) inside the cluster; gRPC allowed for hot internal paths (Master doc §6.3.8) | REST first for simplicity; gRPC where latency matters (feed fan-in, permission checks) |
| Events | **NATS JetStream** | Durable consumers, replay, light to run. The Master doc names Redis Pub/Sub, but Pub/Sub loses messages when a consumer is down, which is not acceptable for `account.deleted` or wallet events. Redis Pub/Sub stays for Socket.IO fan-out only. |
| Relational | PostgreSQL 16 (+ PostGIS for locations), schema per service, PgBouncer | Master doc primary database; schema isolation without a server per service |
| Documents | MongoDB 7 replica set | Notifications (today), chat (Master doc) |
| Cache/state | Redis 7 | Sessions, OTP, rate limits, unread counters, Socket.IO adapter |
| Search | Meilisearch (MIT) | Decided in the search architecture doc (Tamil, licence, operational weight) |
| Files | S3-compatible object storage + CDN (AWS S3 + CloudFront per the Master doc) | No bytes on local disk (AGENTS.md rule 5) |
| Orchestration | Kubernetes (managed) for production; Docker Compose for local and staging until the cluster exists | Independent scaling, rolling updates, HPA autoscaling |
| Observability | OpenTelemetry SDK in a shared library; Prometheus, Grafana, Loki, Tempo | One trace across gateway → services → events |

---

## 4. Per-service design

**Conventions for this section:**
- **Tables:** every table name is its current name; it moves into the service's own schema (§6). New tables are marked *new*.
- **Routes:** the routes are today's public paths, kept unchanged.

### 4.1 Identity & Access (`identity-service`)

- **Owns:**
  - `users`: identity columns only (email, phone, password hash, status, account type, date of birth). Profile columns move to profile (§6.3).
  - `user_devices`.
  - Redis `session:*`, `trusted:*`, `otp:*`, `oauth:*`.
  - `audit_log` rows for its own actions.
- **Routes:**
  - `/api/auth/*` (incl. `/api/auth/org/*`, `/api/auth/callback`)
  - `/api/session/*`
  - `/api/account/*` (settings, password, contact, sessions, login-activity, deletion)
  - `/.well-known/jwks.json`
- **Emits:**
  - `user.created`
  - `user.updated` (name, contact)
  - `user.suspended`
  - `session.ended` (today the Redis channel `session-ended`)
  - `account.deletion_requested`
- **Consumes:**
  - `account.data_erased.<service>` confirmations, to complete deletion.
- **Calls:**
  - None synchronously on the request path.
  - Signup tokens become an event (`user.created` → wallet), no longer an in-transaction write.
- **Workers:** device retention sweep, deletion saga.
- **Scaling:** stateless, N replicas. Session checks happen in every service through `libs/security` (§7), so identity is not on every request's path.

### 4.2 Profile & Persona (`profile-service`)

- **Owns:**
  - `profiles` (*new*: profile columns split out of `users`)
  - `user_education`, `user_employment`, `user_resumes`
  - certifications and privacy settings (today inside `users` JSON)
- **Routes:** `/api/profile/*`, `/api/people/:username`
- **Emits:** `profile.updated`, `profile.visibility_changed`
- **Consumes:**
  - `user.created` (create an empty profile)
  - `user.updated`
  - `account.deletion_requested`
- **Calls:**
  - relationship (is the viewer connected, for the privacy check);
  - organization (resolve page references for education and employment).
- **Workers:** resume parsing (CPU-heavy; its own worker deployment).

### 4.3 Organization (`organization-service`)

- **Owns:**
  - `organizations`, `org_members` (admins of the account)
  - `institutions`, `institution_members`, `institution_departments`, `recognised_institutions`
  - `account_stats`, `account_daily_stats`
- **Routes:**
  - `/api/org/profile/*`, `/api/org/dashboard/*`, `/api/org/verification/*`
  - `/api/pages/*`
- **Emits:**
  - `organization.created`, `organization.updated`
  - `organization.verification_requested`
  - `organization.stats_changed` (live dashboard)
- **Consumes:**
  - `organization.verification_decided` (from admin)
  - `post.published` (stats)
  - `relationship.follow_changed` (follower counts)
  - `account.deletion_requested`
- **Workers:** daily stats rollup.

### 4.4 Relationship (`relationship-service`)

- **Owns:**
  - `user_connections`, `org_follows`
  - `org_affiliations`, `affiliation_removals`
  - blocks (today inside `user_connections`)
  - Redis `invites:*`, `suggestions:*`
- **Routes:**
  - `/api/relationships/*`
  - `/api/orgs/:orgId/follow`, `/api/orgs/following`
  - `/api/affiliations/*`, `/api/org/people/*`
- **Emits:**
  - `connection.requested`, `connection.accepted`, `connection.removed`
  - `user.blocked`
  - `relationship.follow_changed`
  - `affiliation.changed`
- **Consumes:**
  - `profile.updated` (sync affiliations from employment and education; replaces today's in-transaction `syncUser`)
  - `account.deletion_requested`
- **Internal API:**
  - `GET /internal/relationships/visibility?viewer=&subject=`: connected, blocked, shared org.
  - `GET /internal/followers/:orgId?cursor=`: paged, for fan-out.
- **Scaling:** read-heavy. Cache the visibility answers in Redis.

### 4.5 Post (`post-service`)

- **Owns:**
  - `posts`, `post_attachments` (file ids only; bytes live in media)
  - type workflows (*new*): `job_applications`, `hackathon_registrations`, `hackathon_submissions`, `event_registrations`, `resource_bookings` (Master doc §7.3.11–14)
- **Routes:**
  - `/api/posts/*` (drafts, publish, attachments links)
  - `/api/me/post-stats` stays an alias served by feed
- **Publish flow** (replaces today's single transaction that writes credits, alert jobs and fan-out jobs):
  1. Post calls wallet `POST /internal/wallet/debits` with idempotency key `publish:<postId>:<version>`. Wallet reserves the token.
  2. Post marks the post published and writes `post.published` to its outbox, **in one transaction**.
  3. Post calls wallet `…/debits/:id/commit`. If step 2 fails, it calls `…/release`, and a reconciler releases reservations older than 15 minutes.
- **Emits:** `post.published`, `post.updated`, `post.deleted`, `application.submitted`, `registration.created`
- **Consumes:**
  - `media.file_scanned` (attachment ready or rejected)
  - `user.blocked` (hide)
  - `account.deletion_requested`

### 4.6 Social Feed (`feed-service`)

- **Owns:** `post_likes`, `post_reshares`, `post_comments`, `post_stats`, and a feed read model (*new*: per-user timelines, Redis or Postgres)
- **Routes:**
  - `/api/feed/*`
  - like, reshare and comment routes under `/api/posts/:id/(like|reshare|comments)`, routed by the gateway (§5)
  - `/api/me/*`
- **Emits:** `post.liked`, `post.commented`, `post.reshared`
- **Consumes:**
  - `post.published`, `post.updated`, `post.deleted` (its read model)
  - `connection.accepted`, `relationship.follow_changed` (timeline inputs)
  - `user.blocked`, `account.deletion_requested`
- **Scaling:** the busiest read path (~100 req/s per 100k users in the baseline envelope). It scales on its own and serves from the read model, not from joins across services.

### 4.7 Wallet (`wallet-service`)

- **Owns:**
  - `wallets` (*new*)
  - `token_ledger` (today `credit_ledger`; append-only)
  - `token_task_prices`, `token_reservations`, `withdrawals` (*new*)
  - Redis `wallet:*`
- **Routes:**
  - `/api/wallet/*` (*new* canonical)
  - alias `/api/posts/credits/history`
- **Internal API:** `POST /internal/wallet/debits` (reserve), `…/commit`, `…/release`, `POST /internal/wallet/credits`. All are idempotent.
- **Emits:** `wallet.credited`, `wallet.debited`, `wallet.low_balance`
- **Consumes:**
  - `user.created` (signup tokens, idempotent on user id)
  - `payment.captured` (top-up)
  - `account.deletion_requested`: the ledger is kept as a financial record, anonymised as per counsel.
- **Rules:** row lock and advisory lock per wallet; ledger insert and balance update in one transaction; a replay returns the first result.

### 4.8 Payment (`payment-service`)

- **Owns:** `payment_orders`, `payment_events` (webhook log), `refunds` (*new*). Razorpay secrets live only here.
- **Routes:** `/api/payments/*`, `/api/payments/webhooks/razorpay` (public, signature-verified)
- **Emits:** `payment.captured`, `payment.failed`, `payment.refunded`
- **Rules:** webhook signature check; idempotency on the provider's event id; no other service sees provider keys.

### 4.9 Notification (`notification-service`)

- **Owns:**
  - MongoDB `notifications`
  - `notification_preferences`, `email_outbox`
  - `notification_rules`, `notification_rule_anchors`, `alert_matches`, `alert_match_jobs`
  - `org_fanout_jobs`
  - Redis `notif:*`, `digest:*`, `unsubscribe-digest:*`
- **Routes:**
  - `/api/notifications/*`, `/api/notification-rules/*`
  - `/socket.io` (the only live connection; messaging gets its own namespace, §8)
- **Consumes, nearly everything user-facing:**
  - `connection.requested` / `accepted`
  - `post.published` (custom alerts, org fan-out)
  - `post.liked` / `commented`
  - `organization.verification_decided`
  - `wallet.credited`, `wallet.low_balance`
  - `session.ended` (tell the browser)
  - `user.created` (welcome)
  - `account.deletion_requested`
- **Calls:** relationship (followers, paged), profile (display names, cached).
- **Workers:** email sender, alert matcher, org fan-out, digest, retention sweep.
- **Scaling:**
  - Socket replicas scale with connections (Redis adapter).
  - Workers scale with queue depth.

### 4.10 File/Media (`media-service`)

- **Owns:** `files` (*new*: key, owner, type, size, scan state, purpose) and the object-storage bucket.
- **Routes:** `/api/files/*` (*new*), and the attachment upload/download paths under `/api/posts/:postId/attachments/*`, routed here by the gateway.
- **Flow:**
  1. The client uploads through a signed URL, or streams through media.
  2. Upload checks run (`media` checks today: type, size, zip inspection).
  3. The file is quarantined until it is scanned.
  4. Media emits `media.file_scanned`.
  5. Downloads use short-lived signed URLs through the CDN.
- **Emits:** `media.file_uploaded`, `media.file_scanned`, `media.file_deleted`
- **Consumes:** `post.deleted`, `account.deletion_requested`

### 4.11 Administration (`admin-service`)

- **Owns:**
  - `platform_admins`
  - moderation cases (*new*)
  - the central audit index (*new*), fed by `audit.*` events
- **Routes:** `/api/platform/*` on a separate admin host, reachable only by IP allowlist or VPN, with MFA.
- **Emits:** `organization.verification_decided`, `moderation.action_taken`
- **Consumes:** `organization.verification_requested`, `audit.*`

### 4.12 Search (`search-service`)

- **Owns:**
  - `search_index_jobs` (outbox target), Meilisearch indexes (people, posts, organisations, institutions, skills, locations)
  - directory tables `locations`, `location_aliases`, `institution_aliases`, `skills`, `organization_aliases` (search architecture doc §4)
- **Routes:** `/api/search`, `/api/search/suggest`
- **Consumes:**
  - `profile.updated` / `visibility_changed`
  - `post.published` / `updated` / `deleted`
  - `organization.updated`
  - `user.blocked`
  - `account.deletion_requested`
- **Rules:**
  - The engine returns candidates only.
  - Every result is re-checked against the owner's visibility API before it is returned.
  - Private profiles and under-18 profiles are never indexed.

### 4.13 Messaging (`messaging-service`)

- **Owns:** MongoDB `conversations`, `messages`, `participants`, plus Redis presence. Storage choice per `docs/features/direct-messaging-spec.md`: the spec recommends Postgres for search sync, while the Master doc says MongoDB. **Decision needed (§13).**
- **Routes:** `/api/messaging/*`, socket namespace `/messaging`
- **Calls:** relationship (who may message whom: connections only for under-18 and unknown-age users, spec D2)
- **Emits:** `message.sent` (for notification of offline users)
- **Status:** no code yet. It is built as a service from its first line.

---

## 5. API gateway routing

The routes below are today's public paths. Longest match wins.

| Path | Service |
|---|---|
| `/api/auth/*`, `/api/session/*`, `/api/account/*`, `/.well-known/jwks.json` | identity |
| `/api/profile/*`, `/api/people/*` | profile |
| `/api/org/profile/*`, `/api/org/dashboard/*`, `/api/org/verification/*`, `/api/pages/*` | organization |
| `/api/relationships/*`, `/api/orgs/*`, `/api/affiliations/*`, `/api/org/people/*` | relationship |
| `/api/posts/:id/like`, `/api/posts/:id/reshare`, `/api/posts/:id/comments*`, `/api/feed/*`, `/api/me/*` | feed |
| `/api/posts/:postId/attachments/*`, `/api/files/*` | media |
| `/api/posts/credits/*` (alias), `/api/wallet/*` | wallet |
| `/api/posts/*` (everything else) | post |
| `/api/payments/*` | payment |
| `/api/notifications/*`, `/api/notification-rules/*`, `/socket.io/*` | notification |
| `/api/search*` | search |
| `/api/messaging/*`, `/socket.io` namespace `/messaging` | messaging |
| `/api/platform/*` (admin host only) | admin |
| `/health` (gateway), `/internal/*` | **never routed publicly** |

**Gateway rules:**
- **Request IDs:** every request gets `X-Request-ID` and W3C `traceparent`.
- **Timeouts:**
  - API: 30 s.
  - Uploads: 120 s, with the body limit matching media's limit.
  - Socket.IO: long idle.
- **Retries:** for idempotent GETs only.
- **Rate limits:**
  - Per-user for authenticated routes, per-IP for anonymous ones (AGENTS.md rule 7).
  - The fine-grained per-action limits stay in the services.
- **Versioning:** today's paths are v1. A breaking change ships as `/api/v2/...`, routed by path.

---

## 6. Data design

### 6.1 Ownership of every current table

All 33 Prisma models, by owner:

| Service | Tables (current names) |
|---|---|
| identity | `users` (identity columns), `user_devices` |
| profile | `user_education`, `user_employment`, `user_resumes`, *new* `profiles` |
| organization | `organizations`, `org_members`, `institutions`, `institution_members`, `institution_departments`, `recognised_institutions`, `account_stats`, `account_daily_stats` |
| relationship | `user_connections`, `org_follows`, `org_affiliations`, `affiliation_removals` |
| post | `posts`, `post_attachments` |
| feed | `post_likes`, `post_reshares`, `post_comments`, `post_stats` |
| wallet | `credit_ledger` (→ `token_ledger`) |
| notification | `notification_preferences`, `email_outbox`, `notification_rules`, `notification_rule_anchors`, `alert_matches`, `alert_match_jobs`, `org_fanout_jobs` (+ Mongo `notifications`) |
| admin | `platform_admins` |
| every service | its own `audit_log` (same shape, from `libs/audit`), shipped to admin's central index by event |

### 6.2 Storage layout

- **Postgres:**
  - One cluster (primary + replicas), PgBouncer in front.
  - One schema per service: `identity`, `profile`, `organization`, `relationship`, `post`, `feed`, `wallet`, `payment`, `notification`, `media`, `admin`, `search`, `messaging`.
  - One database role per service, with grants on its own schema only. A wrong cross-schema write fails at the database, not in review.
- **Migrations:**
  - One Prisma schema and migration history per service, in `database/postgres/<service>/`.
  - Each runs as a pre-deploy job of its service.
  - Every change uses expand → migrate → contract.
- **Cross-service references:**
  - Plain UUID columns with **no foreign keys across schemas**.
  - Integrity comes from events: a `user.deleted`-style event triggers cleanup.
- **MongoDB:** database `notification`, database `messaging`.
- **Redis:** key prefixes registered per service in `database/redis/key-registry.md`, enforced through `libs/cache`.

### 6.3 Splitting the `users` table

`users` is written from 12 folders today. Ownership after the split:
- **Identity keeps** the account: email, phone, password hash, status, account type, date of birth, consent flags.
- **Profile gets** a new `profile.profiles` table: username, names, photo, headline, about, location, personas, privacy settings, certifications. It is filled by a backfill migration.
- **Every other service** reads names and photos from profile (cached) or from the `profile.updated` event, never from the table.

### 6.4 Moving from today's single schema

1. Freeze the current 55-migration history as **baseline v1** (no rewrite).
2. Create the per-service schemas.
3. `ALTER TABLE … SET SCHEMA <service>` per table in one migration. The data stays where it is; the move is a catalogue change.
4. Split `users` → `profiles` with a backfill, then drop the moved columns after every reader has switched (contract step).
5. Replace cross-schema foreign keys with event-driven cleanup.

---

## 7. Authentication and security

- **Tokens:**
  - Identity signs access tokens with **RS256/EdDSA**. The keys rotate, and the public keys are published at `/.well-known/jwks.json`.
  - This replaces today's HS256 shared secret, which every service would otherwise need and could then use to mint tokens.
- **Sessions:**
  - The Redis session record stays the source of truth (idle timeout, 30-day cap, 3 devices, immediate logout).
  - `libs/security` verifies the JWT locally, then reads the session from Redis directly. Identity is never called per request.
- **Logout and Terminate:**
  - Identity publishes `session.ended`.
  - Notification tells the browser at once (the 14 Nov fix, kept).
- **Gateway:** pre-checks the JWT signature and rejects garbage early. Services still check sessions and permissions.
- **Service-to-service:** short-lived service tokens (`sub` = caller, `aud` = callee), issued by identity's client-credentials endpoint. Each callee keeps an allowlist. mTLS comes with the Kubernetes service mesh.
- **Admin:** separate host, IP allowlist or VPN, MFA, separate session pool, every action audited.
- **Secrets:** a secret manager (cloud Secrets Manager or Vault). No `.env` on servers in production.
- **Public endpoints:** today's `@Public()` routes (sign-up, login, OTP, password reset, OAuth callbacks, public org and institution pages, unsubscribe, health, payment webhook).

---

## 8. Events

**Envelope (`libs/contracts/events`):** `{ id, type, version, occurredAt, aggregateId, actorId, data, traceparent }`

**Delivery:**
- Outbox row written in the same transaction as the change.
- The dispatcher publishes it to NATS JetStream.
- Delivery is at least once; consumers dedupe on `id`.
- Ordering is per `aggregateId`; dead letters go to a DLQ with an alert.

| Event | Producer | Consumers |
|---|---|---|
| `user.created` | identity | profile, wallet, notification |
| `user.updated`, `user.suspended` | identity | profile, search, feed |
| `session.ended` | identity | notification |
| `account.deletion_requested` | identity | **every service** |
| `account.data_erased` | every service | identity (the deletion saga completes when all confirm) |
| `profile.updated`, `profile.visibility_changed` | profile | relationship, search, feed, notification |
| `organization.updated` | organization | search, profile |
| `organization.verification_requested` | organization | admin |
| `organization.verification_decided` | admin | organization, notification |
| `connection.requested`, `connection.accepted`, `connection.removed`, `user.blocked`, `relationship.follow_changed`, `affiliation.changed` | relationship | feed, notification, search, organization |
| `post.published`, `post.updated`, `post.deleted` | post | feed, notification (alerts, fan-out), search, organization (stats), media |
| `post.liked`, `post.commented`, `post.reshared` | feed | notification, organization (stats) |
| `application.submitted`, `registration.created` | post | notification |
| `wallet.credited`, `wallet.debited`, `wallet.low_balance` | wallet | notification |
| `payment.captured`, `payment.failed`, `payment.refunded` | payment | wallet, notification |
| `media.file_scanned`, `media.file_deleted` | media | post |
| `message.sent` | messaging | notification |
| `audit.*` | every service | admin |

---

## 9. Real-time

- **One realtime layer for now:** the Socket.IO gateway in `notification-service`, with the Redis adapter for cross-replica fan-out.
- **Messaging** gets its own namespace (`/messaging`) and its own deployment when it ships. Message delivery needs acknowledgements and ordering that notifications do not.
- **Auth:** the session cookie at the handshake; the socket is dropped on `session.ended`.
- **Through the gateway:** WebSocket upgrade with long idle timeouts. Either websocket-only transport, or sticky sessions if long-polling is kept.

---

## 10. Deployment

| Environment | Topology |
|---|---|
| **Local** | Docker Compose with every service, plus Postgres, Mongo, Redis, NATS, Meilisearch, MinIO (S3) and Kong. Compose **profiles** let a developer start only the services they work on. |
| **Staging** | Compose on the VM until the cluster exists. Same images and env-var names as production. |
| **Production** | Managed Kubernetes: one Deployment + HPA per service, separate worker Deployments, Kong as ingress, managed Postgres / Redis / Mongo where available, S3 + CloudFront. |

**Every service:**
- `/health` (liveness) and `/ready` (dependencies reachable);
- graceful shutdown on `SIGTERM`;
- resource requests and limits;
- JSON logs to stdout;
- OpenTelemetry traces and Prometheus metrics.

**CI/CD:**
- One pipeline per service, using path filters on `backend/apps/<svc>/**`, `backend/libs/**` and `database/postgres/<svc>/**`.
- Images tagged with the commit SHA.
- Migration job, then a rolling deploy.
- Rollback = the previous image tag, with expand/contract schemas so it stays safe.

---

## 11. Target repository structure

Root names follow `docs/architecture/final-repository-structure.md` (lowercase, a README in every folder).

```text
I2HUB/
├── frontend/                         Next.js web (feature folders mirror the services)
│   └── src/{app,features,shared}/
├── backend/
│   ├── nest-cli.json                 Nest monorepo: one project per app and lib
│   ├── package.json                  one lockfile for all services
│   ├── apps/
│   │   ├── identity-service/         src/{main.ts,app.module.ts,modules/…,workers/}, Dockerfile, README.md
│   │   ├── profile-service/
│   │   ├── organization-service/
│   │   ├── relationship-service/
│   │   ├── post-service/
│   │   ├── feed-service/
│   │   ├── wallet-service/
│   │   ├── payment-service/
│   │   ├── notification-service/
│   │   ├── media-service/
│   │   ├── admin-service/
│   │   ├── search-service/
│   │   └── messaging-service/        README only until messaging is built
│   └── libs/
│       ├── security/                 JWT/JWKS verify, session check, permissions guards, service tokens
│       ├── database/                 Prisma client factory, transactions, keyset paging
│       ├── cache/                    Redis client + key registry
│       ├── events/                   outbox, dispatcher, consumer base, idempotency
│       ├── contracts/                API DTOs and event schemas (shared with frontend types)
│       ├── audit/                    audit_log writer
│       ├── observability/            OpenTelemetry, logger, metrics, request IDs
│       ├── rate-limit/
│       ├── mail/                     email transport (used by notification only)
│       ├── storage/                  object-storage client (used by media only)
│       └── common/                   age, slug, validation helpers
├── database/
│   ├── postgres/<service>/           schema.prisma, migrations/, seeds/ (one per service)
│   ├── postgres/baseline/            the frozen 55-migration history (v1)
│   ├── mongodb/{notification,messaging}/
│   ├── redis/key-registry.md
│   ├── search/                       Meilisearch index settings
│   └── ownership.md
├── infra/
│   ├── gateway/kong.yml              declarative routes (§5)
│   ├── compose/                      local + staging compose files
│   ├── k8s/<service>/                Helm chart per service
│   └── observability/
├── scripts/                          docs:check, new-service generator, dev helpers
├── docs/
├── docker-compose.yml                local entry point (includes infra/compose)
├── README.md
└── AGENTS.md
```

---

## 12. Where today's code goes (file-level move map)

**Backend** (`services/identity-access/src/` → `backend/`):

| Today | Goes to |
|---|---|
| `auth/` (controllers, registration, google, dto), `otp/`, `account/` | `apps/identity-service/src/modules/{auth,otp,account}` |
| `auth/session/*`, `auth/rbac/*` | `libs/security` (verification, guards) + `apps/identity-service` (issuing, session store writes, device retention) |
| `profile/` (incl. `resume/`), `people/people.controller` (`/api/people/:username`), `people/profile-access.ts` | `apps/profile-service` |
| `people/search.service.ts`, `people/dto/search-query.dto.ts` | `apps/search-service` |
| `organisation/` | `apps/organization-service` |
| `relationships/` (connections, follows, suggestions), `affiliations/` | `apps/relationship-service` |
| `relationships/org-post-fanout.service.ts`, `org-fanout-worker.service.ts` | `apps/notification-service/workers` |
| `post/` (drafts, attachments links), `posts/posts.*`, `post-types` | `apps/post-service` |
| `posts/feed.*`, `posts/engagement.service.ts`, `posts/activity.service.ts`, `posts/profile-stats.controller.ts` | `apps/feed-service` |
| `posts/signup-credits.ts`, credit writes in `post/drafts/posts.service.ts` | `apps/wallet-service` (signup via `user.created`, debit via the internal API) |
| `notifications/`, `alerts/`, `mail/` (digest, templates, outbox, worker) | `apps/notification-service` |
| `storage/`, `media/`, `post/attachments/*` (upload, scan, cleanup) | `apps/media-service` (+ `libs/storage`) |
| `platform/` | `apps/admin-service` |
| `prisma/`, `mongo/`, `redis/`, `rate-limit/`, `audit/`, `geo/`, `common/`, `health/` | `libs/{database,cache,rate-limit,audit,common}`; `health` → each app; `geo` → `apps/identity-service` (sign-in city) |
| `prisma/schema.prisma` + `migrations/` | `database/postgres/baseline/`, then split per service (§6.4) |

**Frontend** (`apps/web` → `frontend/`): feature folders named after the services, as in `final-repository-structure.md` §2.2. API clients go into each feature's `api/` folder, pointing at the same public paths.

---

## 13. Implementation order

These steps happen **after** the current work is committed and on an approved branch. Each step is one reviewable PR with CI.

| # | Step | Result |
|---|---|---|
| 1 | **Root move:** `apps/web` → `frontend`, `services/identity-access` → `backend/apps/identity-service` (whole app, still everything); `database/`, `infra/` created | Same behaviour, new layout |
| 2 | **Libraries:** extract `libs/security, database, cache, events, contracts, audit, observability, rate-limit, common` from the current code | Every future service starts on shared code |
| 3 | **Platform:** NATS, Kong (declarative routes all pointing at the one app), OpenTelemetry, PgBouncer, MinIO, JWKS signing | The infrastructure of §3 exists |
| 4 | **Schemas:** per-service Postgres schemas and roles; tables moved with `SET SCHEMA`; `users` → `profiles` split | Data ownership enforced by the database |
| 5 | **Carve services out**, in this order: notification, media, search, wallet, payment, admin, relationship, organization, profile, feed, post, identity | One app per service; Kong routes switch one by one; old code deleted after each switch |
| 6 | **New services:** messaging (and AI when approved) | Built as services from the start |
| 7 | **Production:** Kubernetes charts, autoscaling, secrets manager, Cloudflare, observability dashboards and alerts | Production topology |

**Rules for every step:**
- A move commit contains no logic change.
- No public path changes.
- Each service gets its README, `/health`, `/ready` and tests before its route switches.

---

## 14. Decisions taken in this document

The user asked on 14 Nov 2026 for "the proper one". Recommendations stand unless overridden:

1. **Wallet and Token are one service** (money safety).
2. **Relationship covers person↔person and person↔organisation.**
3. **Search and Messaging are services 12 and 13;** AI is reserved.
4. **Events go over NATS JetStream,** not Redis Pub/Sub (Redis Pub/Sub stays for Socket.IO).
5. **Kong is the API gateway:** the free gateway first, Kong Enterprise when outside developer APIs need it. It sits behind Cloudflare and Caddy or the cloud load balancer. Paid is accepted; plain NGINX is not used as the gateway.
6. **One Postgres cluster, one schema and one role per service.**

### Still open

| Item | Options | Default if unanswered |
|---|---|---|
| Messaging storage | MongoDB (Master doc) or Postgres (messaging spec, for search sync) | Postgres, per the spec's reasoning |
| GitHub OAuth (Master doc §6.4.2) | build now / later | later |
| Cloud provider for production Kubernetes and S3 | AWS (Master doc names S3/CloudFront) / other | AWS |
| Restructuring branch name | | `chore/microservices-restructure` from `development`, **needs your approval** |
