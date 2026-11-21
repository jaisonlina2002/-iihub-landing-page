# I2HUB: API Gateway and Microservices Discovery

| | |
|---|---|
| Date | 14 Nov 2026 |
| Type | **Read-only discovery.** No code, configuration, container, branch or data was changed. |
| Branch inspected | `feature/S6-notifications` @ `49cf91c3`, the same commit as `origin/development` |
| Working tree at start | `apps/web/tsconfig.json` modified (build reformat); untracked `.claude/`, `docs/HANDOFF.md`, `docs/PROJECT_MEMORY.md`, `docs/architecture/`, `docs/features/direct-messaging-spec.md`. All left untouched. This file is new and overwrites nothing. |

**Evidence labels**

- **[V] Verified.** Read in the repository; a path is given.
- **[A] Assumption.** Not provable from the repo; needs confirmation.
- **[R] Recommendation.**

Product facts the code cannot show (traffic, budget, SLOs, team size, cloud provider) are listed in section 18, not guessed.

---

## 1. Executive summary

1. **I2HUB runs as one NestJS 12 application behind one Caddy 2 container on one VM** [V].
   - **No Nginx, Cloudflare, Kong or message broker exists anywhere in the repo or the staging stack** [V].
   - **Edge:** Caddy terminates TLS (Let's Encrypt) and sends `staging.i2hub.in` to the web container and `api-staging.i2hub.in` to the API container.
2. **The backend is a modular monolith:**
   - 21 Nest modules and 25 controllers.
   - One Postgres schema with 33 Prisma models.
   - One MongoDB collection (`notifications`).
   - Redis for sessions, OTP, rate limits, cache and the Socket.IO adapter.
   - 7 background loops in-process.
3. **Authentication is the hardest part to extract, not the easiest.**
   - Every request is checked by a global guard against a **live session in Redis**, on top of an **HS256 JWT signed with a shared secret**.
   - Registration writes credits inside its own transaction.
   - Sign-in sends notifications.
   - Splitting auth out first would put a network call on every request, or force the shared secret onto every service.
4. **The repo already has the building blocks of asynchronous messaging.**
   - **Transactional outbox and job tables:** `email_outbox`, `alert_match_jobs`, `org_fanout_jobs`, drained with `FOR UPDATE SKIP LOCKED` and leases.
   - **Postgres `LISTEN/NOTIFY`:** dashboard live counters.
   - A broker is **not** needed to start extracting services.
5. **Recommendation [R]: strangler-fig migration, no big-bang rewrite.**
   - **Edge:** keep Caddy. Add path routing to more than one upstream when the second service exists.
   - **Gateway:** do **not** introduce Kong until a concrete need appears that Caddy plus in-service guards cannot meet (section 8).
   - **First extractions:** the background **workers**, the **realtime/notifications** service, and **media/uploads**.
   - **Last extractions:** auth and posts.
6. **Must be fixed before running more than one API replica:**
   - Three sweeps run on `setInterval` **without a lock** (section 13).
   - MongoDB runs standalone with no replica set.
   - Uploads sit on the VM's local disk (`/srv/media`).

---

## 2. Current infrastructure architecture

### 2.1 Verified request flow

```text
Browser
  │  DNS: GoDaddy (ns13/ns14.domaincontrol.com), no Cloudflare/CDN/WAF
  │        [docs/security/staging-security-audit.md §1]
  ▼
i2hub-caddy  (caddy:2-alpine, ports 80/443, HTTP/1.1 + HTTP/2, HTTP/3 off)
  │  TLS: Let's Encrypt, certs in volume caddy_data   [deploy/staging/Caddyfile]
  ├── {$WEB_HOST} = staging.i2hub.in      ──► web:3000              (Next.js 15 standalone)
  └── {$API_HOST} = api-staging.i2hub.in  ──► identity-access:4000  (NestJS 12: REST + Socket.IO /socket.io)
                                                ├─► postgres:5432 (Postgres 16)
                                                ├─► redis:6379    (Redis 7, password, AOF)
                                                ├─► mongo:27017   (Mongo 7 standalone, root auth)
                                                └─► /srv/media     (uploads, host disk)
All containers on one bridge network: i2hub-net        [docker-compose.staging.yml]
```

**How the frontend and the API talk:**
- **The browser calls the API directly** at `https://api-staging.i2hub.in`. The address is baked into the bundle as `NEXT_PUBLIC_API_URL` [V: `.github/workflows/deploy.yml`, `apps/web/src/app/api/health/route.ts`].
- **The web container calls the API server-side only for its health route**, using `API_URL=http://identity-access:4000` [V: `docker-compose.staging.yml`, `apps/web/src/app/api/health/route.ts`].

### 2.2 Inventory

| Item | Finding | Evidence |
|---|---|---|
| Frontend | Next.js 15.5, React 19, standalone output | `apps/web/package.json`, `apps/web/next.config.mjs` |
| Backend | NestJS **12** (`@nestjs/core ^12.0.1`), Express adapter, Socket.IO 4.8, Prisma 7.10, mongodb 6.21, ioredis 6 | `services/identity-access/package.json` |
| Reverse proxy | **Caddy 2 only.** `git grep -i nginx` returns nothing. | `deploy/staging/Caddyfile` |
| API domain and routing | Host-based only: one host per container. No path routing at the edge. | `deploy/staging/Caddyfile` |
| Compose (staging) | Project `i2hub_staging`. Services `caddy`, `postgres`, `redis`, `mongo`, `identity-access`, `web`. | `docker-compose.staging.yml` |
| Compose (local) | Same services plus `typesense` (wired, unused by code) | `docker-compose.yml` |
| Dockerfiles | `services/identity-access/Dockerfile` (multi-stage, `node:24-alpine`, Prisma generate, GeoIP DB download), `apps/web/Dockerfile` (multi-stage, standalone) | the files |
| Container names | `i2hub-caddy`, `i2hub-postgres`, `i2hub-redis`, `i2hub-mongo`, `i2hub-identity-access`, `i2hub-web` | `docker-compose.staging.yml` |
| Networks | One: `i2hub-net`. Only Caddy publishes ports. | same |
| TLS | At Caddy, automatic Let's Encrypt (`ACME_EMAIL`) | `Caddyfile` |
| Cloudflare | **Not used.** Recommended but not applied in the security audit (finding F7). | `docs/security/staging-security-audit.md` §1, §5 |
| Deploy | `deploy.yml`, manual (`workflow_dispatch`): build and push images to GHCR, `scp` compose + Caddyfile to `~/i2hub-staging/`, `compose pull`, run `prisma migrate deploy` in the API image, `up -d` | `.github/workflows/deploy.yml` |
| Environment variables | Per service in compose. Secrets come from `~/i2hub-staging/.env` (`POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `MONGO_PASSWORD`, `JWT_SECRET`, `CPASS_*`, `GOOGLE_*`). Template: `deploy/staging/.env.example`. | `docker-compose.staging.yml` |
| Health | API `GET /health` checks Postgres, Redis and Mongo. Container healthchecks on postgres, redis, mongo and the API (`wget /health`). Web and Caddy have none. | `src/health/*`, compose |
| API security headers | Set in `main.ts`: HSTS in production, CSP `default-src 'none'`, nosniff, frame DENY | `services/identity-access/src/main.ts` |
| CORS | Allowlist from `CORS_ORIGINS`, `credentials: true` | `main.ts`, `src/common/cors-origins.ts` |
| Proxy trust | `TRUST_PROXY=1` lets Express trust Caddy's `X-Forwarded-For` | `main.ts`, compose |

---

## 3. Current backend architecture

### 3.1 Modules and routes [V]

**Routes:**
- **No global prefix.** Every controller declares `api/...` itself; health is at `/health`.
- **Socket.IO path:** `/socket.io` [V: `src/notifications/notifications.gateway.ts`].

| Route prefix | Controller (folder) | Module |
|---|---|---|
| `/api/auth/*` | `auth.controller`, `google/google-auth.controller` | auth |
| `/api/auth/org/*` | `org-auth.controller` | auth |
| `/api/session/*` | `session/session-activity.controller` | auth/session |
| `/api/account/*` (incl. `sessions`, `login-activity`) | `account.controller` | account |
| `/api/profile/*` | `profile.controller` | profile |
| `/api/people/:username`, `/api/search`, `/api/search/suggest` | `people.controller` (`@Controller('api')`) | people |
| `/api/relationships/*` | `relationships.controller` | relationships |
| `/api/orgs/:orgId/follow`, `/api/orgs/following` | `org-follow.controller` | relationships |
| `/api/posts/*` (published posts) | `posts/posts.controller` | posts |
| `/api/posts/*` (drafts, publish, `credits/history`) | `post/drafts/posts.controller` | post |
| `/api/posts/:postId/attachments/*` | `post/attachments/post-attachments.controller` | post |
| `/api/feed/*` | `posts/feed.controller` | posts |
| `/api/me/*` (`post-stats`, `activity`) | `posts/profile-stats.controller` | posts |
| `/api/notifications/*` | `notifications.controller` + Socket.IO gateway | notifications |
| `/api/notification-rules/*` | `alerts.controller` | alerts |
| `/api/org/profile`, `/api/org/dashboard`, `/api/org/verification` | organisation controllers | organisation |
| `/api/pages/*` | `pages.controller` | organisation |
| `/api/affiliations/*`, `/api/org/people/*` | affiliations controllers | affiliations |
| `/api/platform/*` | `platform.controller` | platform |
| `/health` | `health.controller` | health |

### 3.2 Authentication strategy [V]

**Access token:**
- **Type:** JWT **HS256** signed with `JWT_SECRET`, with the algorithm pinned. There is no fallback secret.
- **Lifetime:** `JWT_EXPIRES_IN` (30 min on staging).
- **Evidence:** `src/auth/session/jwt.config.ts`, compose.

**Every request is checked against a server-side session:**
- **Every request** must *also* find a **live session in Redis** (`session.service.ts`).
- **Global guard:** `SessionGuard` runs as `APP_GUARD` and accepts the `Authorization: Bearer` header or the httpOnly access-token cookie (`session.guard.ts`).
- **What Redis enforces:** idle timeout (1 h), absolute lifetime (30 days), at most 3 sessions per user, and immediate logout and eviction (`session.constants.ts`).

**Refresh token:**
- Single-use and rotated; it lives inside the session record. Reusing an old one revokes the whole session.
- Its cookie is scoped to `/api/auth` (`session-cookies.ts`).

**Other parts:**
- **Permissions (RBAC):** `auth/rbac/*` holds the guard, decorators and service, plus a separate platform-admin sign-in (`/api/platform/login`).
- **Device trust and OTP:** trusted devices (`trusted-device.service.ts`), OTP in Redis (`otp/`), device retention sweep.

**Consequence:** today, authentication is **stateful per request**. A JWT alone never authorises anything; a Redis session lookup always happens. That is good for revocation, and it is the key constraint when designing distributed auth (section 9).

### 3.3 Background work [V]

| Loop | File | Multi-replica safe? |
|---|---|---|
| Email outbox sender | `mail/mail-worker.service.ts` + `email-outbox.service.ts` | **Yes:** `FOR UPDATE SKIP LOCKED` + lease |
| Alert matcher | `alerts/alert-worker.service.ts` + `alert-matcher.service.ts` | **Yes:** `SKIP LOCKED` |
| Org post fan-out | `relationships/org-fanout-worker.service.ts` + `org-post-fanout.service.ts` | **Yes:** lease + `SKIP LOCKED` |
| Device retention sweep | `auth/session/device-retention.service.ts` | **No lock found** (`setInterval`, no lock or lease) |
| Notification retention sweep | `notifications/notification-retention.service.ts` | **No lock found** |
| Attachment cleanup sweep | `post/attachments/attachment-cleanup.service.ts` | **No lock found** |
| Dashboard live counters | `notifications/dashboard-live.service.ts` (Postgres `LISTEN` on the `account_stats` trigger channel) | Yes by design: each instance listens and emits only to its own sockets |

[A] The three unlocked sweeps are probably idempotent deletes. That is not verified, so they may run twice per tick on two replicas.

### 3.4 WebSockets [V]

**Gateway** (`notifications.gateway.ts`):
- **Owner:** the notifications module.
- **Path:** `/socket.io`.
- **Origin checks:** `cors` for long-polling plus `allowRequest` for the WebSocket upgrade.
- **Auth:** the session cookie at the handshake, as a background check that does not extend the idle window.
- **Scale-out:** `@socket.io/redis-adapter` is configured (`createAdapter(pub, sub)`).

### 3.5 Dependencies and cycles [V]

These are already documented in `docs/architecture/repository-structure-discovery.md` §9:
- No file-level cycles.
- Three folder-level loops, all through `auth`: auth ↔ notifications, auth ↔ posts (signup credits), auth ↔ organisation (slug).
- There is no shared library package. Everything imports by relative path inside one app.

### 3.6 Observability [V]

- **Nest `Logger`:** used in 34 files.
- **Caddy:** a `log` directive on both hosts.
- **`@nestjs/observe`:** opt-in, off unless configured (`app.module.ts`).
- **Not present:** Prometheus metrics, OpenTelemetry, correlation or request IDs, error tracking and alerting.

---

## 4. Reverse proxy findings

- **Caddy is the only proxy** [V].
  - It does TLS, gzip, access logs and two security headers (`X-Robots-Tag`, removing `Via`).
  - It sends `reverse_proxy` to one upstream per host.
- **Not configured:** path routing, multiple upstreams, health checks, timeouts, retries, request-size limits or rate limits at the edge.
- **Nginx:** not installed, not referenced and not needed for anything the stack does today [V].
- **HTTP/3 is deliberately off.** UDP 443 is not published, and that broke POST uploads [V: Caddyfile comment].

---

## 5. Existing API routing: conflicts with the proposed gateway paths

The routes the brief proposes, checked against the actual routes [V]:

| Proposed route | Reality | Conflict |
|---|---|---|
| `/api/auth/*` → auth | Matches. Also contains `/api/auth/org/*` (org sign-in) and the Google callback `/api/auth/callback`. The refresh cookie is scoped to `/api/auth`. | Low |
| `/api/profile/*` → profile | Matches, but **viewing another person** is `/api/people/:username` | **Medium:** `people` is a different prefix |
| `/api/posts/*` → posts | Three controllers share it: published posts (`posts/`), drafts and publish plus `credits/history` (`post/`), attachments. Feed is `/api/feed`; post stats are `/api/me/*`. | **Medium:** credits history sits under posts |
| `/api/feed/*` → feed | Exists, served by the posts module | Low |
| `/api/network/*` → network | **No such route.** The real routes are `/api/relationships/*` and `/api/orgs/:orgId/follow`. | **High if renamed:** routing must keep the old paths |
| `/api/organisations/*` | **No such route.** The real routes are `/api/org/*`, `/api/pages/*`, `/api/auth/org/*`. `/api/org/people/*` belongs to affiliations, not organisation. | **High:** `/api/org/*` spans two modules |
| `/api/notifications/*` | Matches. Also `/api/notification-rules/*` (custom alerts) and `/socket.io`. | Low |
| `/api/search/*` | `/api/search`, `/api/search/suggest` exist, inside `people` | Low |
| `/api/messaging/*` | **Does not exist** (spec only, untracked `docs/features/direct-messaging-spec.md`) | n/a |
| `/api/credits/*` | **Does not exist.** It is `/api/posts/credits/history`. | **Medium** |

**[R] The gateway routes the paths that exist today.** New paths (`/api/network`, `/api/credits`…) are added only as aliases, and old ones are kept until the web app has moved. There is no breaking rename.

---

## 6. Microservice extraction map

**How the data columns were found:**
- **Tables:** grep for Prisma client calls per folder (`prisma.<model>`, `tx.<model>`), non-test files only.
- **Redis prefixes:** from key literals, so [A] each prefix→owner pairing is inferred.
- **Status:** I = implemented, P = partial, N = not implemented.

| Proposed service | Status | Today's code | Controllers | Tables written or read (main) | Mongo | Redis | Workers | Calls into | WebSocket | Difficulty | Main risks |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **Auth** | I | `auth/` (82 files), `otp/` | auth, org-auth, google-auth, session-activity | User, UserDevice, Organization, OrgMember, Institution (org sign-up), CreditLedger via `signup-credits` | none | `session:`, `trusted:`, `otp:`, `oauth:`, `rate:` | device retention | notifications (sign-in notices), posts (signup credits), organisation (slug), mail | none | **High** | Every request depends on the session check; registration is one transaction across user, org and credits |
| **Profile** | I | `profile/` (incl. resume parser), `people/profile-access.ts` | profile, people (`/api/people/:username`) | User, UserEducation, UserEmployment, UserResume | none | (cache via storage) | none | affiliations (sync), storage, media | none | **Medium** | `profile.service` syncs affiliations inside its transaction; resume parsing is CPU-heavy |
| **Posts** (incl. drafts, attachments, comments, likes) | I | `post/`, `posts/` | posts ×2, attachments, profile-stats | Post, PostAttachment, PostLike, PostComment, PostReshare, PostStats, **CreditLedger (publish debit)**, **AlertMatchJob**, **OrgFanoutJob** | none | (rate limit) | attachment cleanup | alerts, relationships, notifications, storage, media | none | **High** | Publishing writes credits, alert jobs and fan-out jobs **in one transaction** |
| **Feed** | I (inside posts) | `posts/feed.*` | feed | Post, UserConnection, OrgFollow (reads) | none | none | none | posts | none | **Medium** | It is a read model over posts and the network graph; splitting it needs replicated data or synchronous calls |
| **Network** | I | `relationships/` | relationships, org-follow | UserConnection, OrgFollow, OrgFanoutJob | none | `invites:`, `suggestions:` | org fan-out | notifications, alerts | none | **Medium** | The weekly invite limit and suggestions use Redis and Postgres together |
| **Organisation** | I | `organisation/`, `affiliations/` | org profile, dashboard, verification, pages, affiliations, org-people | Organization, Institution, OrgMember, OrgAffiliation, AffiliationRemoval, AccountStats | none | `organization:` | none | posts (reads), platform | dashboard live (via notifications) | **Medium** | Institutions and organisations share tables; `AccountStats` is updated by a trigger |
| **Notifications** | I | `notifications/`, `mail/` | notifications | NotificationPreference, EmailOutbox, OrgMember (reads) | **notifications** | `notif:`, `digest:` | retention, mail sender, dashboard live | mail, mongo | **owns `/socket.io`** | **Low–Medium** | The best-bounded module: own store (Mongo), own socket. Sign-in notices come in from auth. |
| **Custom alerts** | I | `alerts/` | notification-rules | NotificationRule(+Anchor), AlertMatch, AlertMatchJob | none | yes | alert matcher | notifications, posts (reads) | none | **Medium** | Matcher reads posts; jobs are inserted by the posts publish transaction |
| **Search** | P | `people/search.service.ts` (Postgres queries) | people (`/api/search*`) | User, UserConnection (reads) | none | none | none | relationships | none | **Low** | No index exists yet. Typesense is wired in local compose but unused; Meilisearch is not present. |
| **Messaging** | **N** | none (untracked spec only) | none | none | none | none | none | none | needs one | n/a | Greenfield: design it as a service from day one |
| **Credits / Wallet** | P | No module: `posts/signup-credits.ts`, publish debit in `post/drafts/posts.service.ts`, history route under posts | (`/api/posts/credits/history`) | **CreditLedger** (+ balance) | none | `wallet:` | none | none | none | **High** | **The only two ledger writes sit inside other modules' transactions** (registration, publish). A money path must stay transactional and idempotent (AGENTS.md rule 6). |
| **Platform admin** | I | `platform/`, `auth/rbac/platform-admin-auth.service.ts` | platform | PlatformAdmin, Organization, Institution | none | (rate limit) | none | notifications, audit | none | **Low** | Separate sign-in already; it writes org verification state, which organisation owns |
| **Account** (not in the brief, but exists) | I | `account/` | account | **Nearly every table** (deletion and export), UserDevice | notifications | `account:` | none | geo, otp, notifications | none | **High** | Deletion must reach every service; it needs a saga or event (`account.deleted`) |
| **Media** (not in the brief) | I | `storage/`, `media/`, attachment upload path | (attachments) | PostAttachment | none | none | attachment cleanup | none | none | **Low–Medium** | Files on local disk; needs object storage first |

**Cross-module database writes to refactor before or while extracting** [V]:

| Writer | Writes | Owner after extraction | Fix |
|---|---|---|---|
| auth registration, google sign-up | CreditLedger (signup credits) | credits | Outbox event `user.created` → credits grants (idempotent on user id) |
| post publish | CreditLedger (debit) | credits | Reserve/commit, or a synchronous credits call **before** publish with an idempotency key; this decides UX on failure |
| post publish | AlertMatchJob, OrgFanoutJob | alerts, network | Outbox event `post.published` |
| profile save | OrgAffiliation (`syncUser`) | organisation (org-people) | Event `profile.updated`, or a synchronous call |
| account deletion | every table | each owner | Event `account.deleted`; each service deletes its own rows and confirms |
| User | written from 12 folders | auth (identity) + profile (profile fields) | Split ownership by column group first |

---

## 7. Gateway technology comparison

**Legend:**
- **N** = native.
- **P** = plugin (open source).
- **E** = Enterprise/paid only.
- **—** = not available; we would build it ourselves.

Product facts are from the vendors' public documentation as of the model's knowledge (mid-2026). **[A] Re-check Kong's OSS release and packaging status before choosing it:** Kong has changed how it distributes OSS builds in recent releases.

| Capability | A. Kong OSS | B. Nginx OSS | E. Caddy | G1. Traefik OSS | G2. Envoy |
|---|---|---|---|---|---|
| Path/host routing | N | N | N | N | N |
| Load balancing, several upstreams | N | N | N | N | N |
| Active health checks | N | **E** (Plus only); passive in OSS | N (active + passive) | N | N |
| WebSocket proxying | N | N (manual `Upgrade` headers) | N (automatic) | N | N |
| Automatic TLS (ACME) | — (separate) | — (certbot) | **N** | N | — |
| JWT validation | P (`jwt` plugin: HS/RS keys configured per consumer) | **E** (`auth_jwt` is Plus) | — (third-party module) | P (middleware or plugin) | N (`jwt_authn`, with remote JWKS) |
| Fetching JWKS from a URL | **E** (OIDC/JWT-signer are Enterprise) | — | — | P (community) | N |
| Checking a Redis session per request (our model) | — (custom Lua plugin) | — (Lua/OpenResty) | — | — | ext_authz service |
| Rate limiting | P (`rate-limiting`, local/cluster/Redis); advanced is **E** | N (`limit_req`, per IP or key) | P (third-party module) | N | N (local/global, with a service) |
| CORS | P | manual headers | N (headers) | N | N |
| Request/response transforms | P | partial | N (headers) | N | N |
| Request size limits | P | N | N | N | N |
| Retries / timeouts / circuit breaking | N (retries, timeouts); passive circuit breaking | retries, timeouts | retries (`lb_try_duration`), timeouts | N | **N (strongest)** |
| Service discovery | DNS, or its own DB | DNS (re-resolve is Plus) | DNS, `dynamic` upstreams | **N** (Docker labels, Kubernetes) | N (xDS) |
| Declarative config | N (DB-less YAML / decK) | N (files) | N (Caddyfile / JSON) | N (labels/YAML) | N (YAML/xDS, verbose) |
| Observability | P (Prometheus, OTel) | access logs; metrics need an exporter | N (Prometheus metrics, logs) | N (Prometheus, OTel) | N |
| Kubernetes | N (Ingress controller) | N (ingress-nginx; maintenance status in flux [A]) | community ingress | **N** | N (Gateway API: Envoy Gateway, Istio) |
| Licence | Apache 2.0 (OSS); Enterprise is paid | BSD-2 (OSS); Plus is paid | Apache 2.0 | MIT | Apache 2.0 |
| Operational complexity | **High**: another tier, its own config, plugins in Lua | Medium | **Low** (already running) | Low–Medium | High |

**The combined options:**

| Option | What it adds over Caddy alone | Cost |
|---|---|---|
| **C. Nginx + Kong** | Nothing Caddy does not already do at the edge | Two new components; certbot to manage. **Not justified.** |
| **D. Caddy + Kong** | Central API keys/consumers, plugin ecosystem, JWT pre-check (HS/RS, no JWKS in OSS), Redis-backed rate limits | A second proxy hop on every request, another config language, and Kong's JWT check **cannot** see our Redis session revocation, so the services must still check sessions |
| **E. Caddy only** | Path routing to several services, load balancing, active health checks, WebSockets, retries, timeouts, size limits, metrics | Auth and rate limits stay in the services (they are already there and per-user, AGENTS.md rule 7) |
| **F. Cloud load balancer + Kong** | Managed HA edge, WAF option | Ties us to a cloud vendor; Kong cost as in D |

### Recommendation [R]

1. **Now:** keep **Caddy as the edge and gateway**. When the first service is extracted, use path-based `reverse_proxy` blocks to more than one upstream, with active health checks, timeouts and `request_body` size limits.
   - It already terminates TLS, proxies WebSockets and logs.
   - Adding Kong today would add a hop and a configuration tier while removing none of the per-request session checks.
2. **Nginx:** not needed. It would duplicate Caddy, and its JWT validation and active health checks are paid features.
3. **Kong:** revisit (option D) only when one of these becomes a real requirement:
   - third-party API consumers with keys and quotas;
   - many teams owning routes;
   - a need for central request transforms.
   - **Before choosing it, confirm the current OSS packaging** [A].
4. **Kubernetes:** when I2HUB moves there, use a **Gateway API** implementation (Envoy Gateway or Traefik). Caddy remains an option for the edge.
5. **Cloudflare (or another edge WAF/CDN) in front:** recommended separately for DDoS, WAF and static caching. It is already an open audit finding (F7).

---

## 8. Recommended gateway architecture [R]

```text
Browser
  │
[Cloudflare: optional, recommended by audit F7]
  │
Caddy (edge + gateway; 2 instances behind a cloud LB once HA is needed)
  ├── staging.i2hub.in                  → web (n replicas)
  └── api-staging.i2hub.in
        ├── /socket.io/*                → realtime service   (sticky or websocket-only, long timeouts)
        ├── /api/notifications/*        → notifications service
        ├── /api/posts/:id/attachments/* → media service       (bigger body limit, longer timeout)
        ├── … one block per extracted service, using TODAY's paths (section 5)
        └── /* (everything else)        → backend monolith    (strangler default route)
  Every request gets X-Request-ID at the edge (header_up X-Request-ID {http.request.uuid})
  Internal services are on a private network only; no public route to /internal/*
```

**Gateway rules:**
- **Health:** `/health` per service, with an active health check from Caddy. Add `/ready` per service, separate from liveness.
- **Graceful shutdown:** enable Nest `app.enableShutdownHooks()` (not set today [V: `main.ts`]) and let workers stop on `SIGTERM`.
- **Timeouts:**
  - API: 30 s.
  - Uploads: longer, with a body limit that matches `upload-guard`.
  - Socket.IO: long idle.
- **Retries:** for idempotent GETs only, never for POSTs. This matters because the HTTP/3 POST-retry incident shows how a stray retry hurts.
- **Versioning:** keep today's unversioned `/api/...`. Add `/api/v2/...` only for a real breaking change, routed by path at the edge.

---

## 9. Authentication and security architecture [R]

**Terms:**
- **Authentication** means "who is this?": the token plus the live session.
- **Authorisation** means "may they do this to this resource?". It stays **in each service**: it depends on ownership, privacy settings and org roles, and **must never be left to the gateway alone**.

| Question | Answer |
|---|---|
| 1. Should Kong (the gateway) validate JWTs? | **Optional pre-filter only.** It can reject garbage early. It cannot replace the session check, because revocation lives in Redis. |
| 2. Should each service validate JWTs? | **Yes.** Through a shared `@i2hub/security` library: verify the signature locally, then check the session (below). |
| 3. How are public keys distributed? | Move from **HS256 shared secret → RS256/EdDSA**. The auth service holds the private key; services fetch `/.well-known/jwks.json` (cached, with key-id rotation). A shared HMAC secret on every service would let any service mint tokens. |
| 4. How do logout and revocation propagate? | **Keep today's model:** the session record in Redis is the source of truth. Services check it with a **direct Redis read** through the shared library, not an HTTP call to auth, so auth is not on every request's path. Keep access tokens short (≤ 15–30 min). Alternative: a revocation set + pub/sub if Redis reads per request become a cost; measure first. |
| 5. Does every internal request need service authentication? | **Yes, from the first extraction.** Use a short-lived service token (client-credentials JWT signed by auth, audience = target service). Add mTLS later with a mesh or Kubernetes; on Compose it is heavy. |
| 6. How does a service know another service may call it? | The JWT `sub` is the calling service and the `aud` is this service. Each service keeps an allowlist of caller to endpoints. |
| 7. How are admin APIs protected? | Separate host or path (`/api/platform/*` already has its own sign-in). IP allowlist or VPN at the edge, MFA, separate session pool, audit log on every action. Never exposed on the same rate limits as public routes. |
| 8. Which endpoints are public? | Today `@Public()` marks them [V: `session.guard.ts`]: sign-up, login, OTP, password reset, Google callback, public org/institution pages, health, unsubscribe. Keep the `@Public()` list as the single source and export it to the gateway configuration. |

**Also:**
- **Sessions and devices** stay owned by auth: max 3, idle and absolute caps, trusted devices.
- **Account suspension** is a session-revoke plus a flag the shared library checks.
- **Secret management:** today secrets live in `~/i2hub-staging/.env` on the VM. Move them to a secret manager (cloud KMS or Secrets Manager, or Vault) before production.

---

## 10. Service communication design [R]

| Use | Mechanism | Examples |
|---|---|---|
| Query that needs an answer now | **REST over HTTP** (internal network, service token, timeouts, no retries on writes) | Feed asks network for "who do I follow"; profile view asks org-people |
| State change other services react to | **Event from a transactional outbox** | `user.created` → credits (signup grant), notifications (welcome) |
| | | `post.published` → alerts (match), network (org fan-out), search (index) |
| | | `post.liked` → notifications, stats |
| | | `connection.accepted` → notifications, feed cache |
| | | `profile.updated` → org-people sync, search |
| | | `wallet.credited` → notifications (wallet email) |
| | | `account.deleted` → every service deletes its own data (saga with confirmations, DPDP retention duty) |
| Money | **Synchronous call with an idempotency key**, ledger insert + balance in one transaction inside credits | Publish debit (AGENTS.md rule 6) |

**Transport choice:**
- **Step 1, no broker:** keep the pattern the repo already uses. Outbox rows in Postgres, drained with `SKIP LOCKED` and leases, give at-least-once delivery, retries and idempotency, with no new infrastructure.
  - Today the consumer tables are per-purpose (`email_outbox`, `alert_match_jobs`, `org_fanout_jobs`).
  - **Generalise them into one `outbox_events` table** with a dispatcher.
- **Step 2, when several services must consume the same event independently, or the outbox drain lags:** add a broker.
  - **NATS JetStream** is light, with durable consumers and replay.
  - **RabbitMQ** is mature, with dead-letter queues and routing.
- **Kafka is not justified:** there is no event-replay, log-compaction or very-high-throughput requirement in the code or the docs.
- **Consumer rules:** every consumer is idempotent (dedupe on event id). Events carry `event_id`, `occurred_at`, `aggregate_id`, `version`, and the trace context.
- **Ordering** per aggregate only, by partition key or per-aggregate sequence.
- **Dead letters:** a `failed` state plus an alert, as the job tables do now.

---

## 11. Database ownership design [R]

**Options compared:**

| Option | Verdict |
|---|---|
| 1. Shared cluster, **separate schemas per service** | **Target.** One Postgres cluster, a `posts`, `identity`, `network`… schema each, one DB role per service with grants only on its schema. |
| 2. Shared cluster, table ownership by convention | **Step 1** (now). Document owners (`database/ownership.md`), forbid cross-owner writes in review and lint. |
| 3. Separate database per service (same server) | Later, per service, when its migrations or load must be isolated. |
| 4. Separate servers | Only where measured load or compliance demands it (for example messaging or search). **Not the default.** |

**Rules:**
- **Transactional boundaries to keep inside one service:**
  - the credits ledger and balance;
  - session creation and device records;
  - post plus its attachments and stats.
- **Migrations once services deploy separately:**
  - Each service owns migrations for its schema.
  - Use **expand → migrate → contract**: add the new column or table, deploy the readers, backfill, switch the writers, remove the old one.
  - Migrations run as a pre-deploy job per service, as `deploy.yml` already does for the monolith.
- **The User table** is split by responsibility first:
  - identity columns (email, password hash, status) → auth;
  - profile columns → profile.
  - Other services read through APIs or a replicated read model.
- **MongoDB:** stays owned by notifications. It needs a **replica set** for HA and for change streams; today it is standalone [V].
- **Redis:** one cluster, **key prefixes per service** with a registry. A separate Redis per service only for heavy workloads (Socket.IO pub/sub, rate limits).
- **Search (Meilisearch):** a rebuildable index fed by `post.published` / `profile.updated` events. Postgres stays the source of truth. [V] No Meilisearch exists today; Typesense is wired locally but unused.

---

## 12. Docker and orchestration recommendation [R]

**Code layout:**
- **One NestJS monorepo:** `backend/apps/<service>`, plus `backend/libs/{security,database,cache,observability,contracts}`.
- **One Dockerfile with a build argument per app,** or one per app sharing a base stage.
- **Dependencies:** one lockfile at first, which avoids version drift; per-app lockfiles only if build times demand it.

**Every service gets:**
- `/health` (liveness) and `/ready` (ready when its databases are reachable);
- `SIGTERM` handling and resource limits;
- logs in JSON to stdout;
- `restart: unless-stopped` (Compose) or probes (Kubernetes).

**Orchestration:**

| Option | Verdict |
|---|---|
| A. Docker Compose | **Now, for staging.** Fine for a handful of services on one VM, but no multi-host HA. |
| B. Docker Swarm | Not recommended: small ecosystem, little momentum. |
| C. Kubernetes (managed: GKE, EKS or AKS) | **Production target.** HPA autoscaling, rolling updates, Gateway API, secrets, multiple nodes. |
| D. Nomad, Cloud Run, ECS | Viable if the team wants less Kubernetes operations work; Cloud Run fits stateless HTTP services but not long-lived sockets or workers. |

**What fits where:**
- **Current staging VM:** the monolith plus 1–3 extracted services (workers, realtime, media) under Compose.
- **Needs future infrastructure:** multi-node HA, managed Postgres with replicas, Mongo replica set, Redis HA, object storage + CDN.
- **Migration path:** Compose → the same images on managed Kubernetes. Generate manifests from the service list and keep the env-var names identical.

---

## 13. High availability and scaling

**Single points of failure today** [V]:

| Single point of failure | Evidence |
|---|---|
| One VM | Everything runs on it |
| One Caddy | Certificates in the `caddy_data` volume |
| One API container | Single instance |
| Postgres single instance | No replica, no connection pooler |
| Redis single | Sessions are lost if it fails: everyone is signed out |
| Mongo standalone | No replica set |
| Uploads on the host disk | `/srv/media` |
| Secrets in a file on the VM | `~/i2hub-staging/.env` |

**Before a second API replica** [R]:
- Add locks to the three unlocked sweeps.
- Choose Socket.IO stickiness (or run websocket-only).
- Move uploads to object storage.
- Put PgBouncer in front of Postgres (Prisma pools per instance multiply connections).

**Scaling path** [R]:
- **Edge:** 2+ Caddy (or Kong) instances behind a cloud load balancer.
- **Stateless services:** N replicas each, autoscaled on CPU/RPS.
- **Feed:** scaled separately, with a cache.
- **Workers:** scaled by queue depth.
- **Datastores:**
  - Postgres primary + replicas, with reads for feed and search on replicas.
  - Redis Sentinel or a managed cluster.
  - Mongo 3-node replica set.
  - Broker clustered only when introduced.
  - Search index rebuilt from events.
- **Rollback:** immutable image tags (already SHA-tagged [V: `deploy.yml`]), expand/contract migrations, and `docs/runbooks/deployment-rollback.md` per service.
- **Disaster recovery:** automated Postgres backups with point-in-time recovery, Mongo backups, Redis AOF (enabled [V]) for warm restarts, and object-storage versioning.

**Metrics needed before any sizing:**
- requests per second per route (peak and average) and p95 latency;
- concurrent sockets;
- posts, likes and comments per day;
- the size of each table and collection and its growth per month;
- Redis memory and operations;
- outbox lag;
- upload volume (GB/day).

None of these are collected yet (section 15).

---

## 14. WebSocket architecture

**Today** [V]:
- **Owner:** the notifications gateway owns `/socket.io`.
- **Auth:** the session cookie at the handshake, plus an Origin allowlist on the upgrade.
- **Scale-out:** a Redis adapter is configured.
- **Live counters:** dashboard events come from Postgres `NOTIFY` per instance.

**Recommendation** [R]:
1. **Extract a `realtime` service:**
   - It owns all socket connections and authenticates through the shared session library.
   - It subscribes to events (`notification.created`, `dashboard.updated`, later `message.sent`) and pushes them to rooms per user.
   - Domain services never hold sockets.
2. **Through Caddy, Kong or a Kubernetes gateway**, all of which proxy WebSockets:
   - Set long read and idle timeouts.
   - Either run Socket.IO **websocket-only**, or keep long-polling with **sticky sessions** (cookie or IP hash). Without stickiness, polling breaks across replicas.
   - [A] The current transport settings were not checked, so confirm them.
3. **Share or separate realtime for notifications and messaging:**
   - **Start shared:** one realtime service, separate namespaces.
   - **Split** messaging realtime only when its connection count or delivery guarantees differ: messaging needs per-message acknowledgements, ordering and offline sync.
4. **Redis adapter:** keep it for fan-out across replicas. At high fan-out, move it to a dedicated Redis or the sharded adapter.

---

## 15. Monitoring and observability [R]

**Today** [V]: Nest `Logger`, Caddy access logs, opt-in `@nestjs/observe`. No metrics, tracing, correlation IDs or alerting.

**Target stack (all open source):**
- **OpenTelemetry SDK** in every service: HTTP, Prisma, ioredis, mongodb and Socket.IO instrumentation.
- **Collector** feeding **Prometheus** (metrics), **Grafana Tempo or Jaeger** (traces) and **Loki** (JSON logs), with **Grafana** dashboards and alerts.
- **Error tracking:** Sentry (self-hosted or SaaS) or GlitchTip.

**Tracing one request:**
- The edge sets `X-Request-ID` and the W3C `traceparent`.
- Every service propagates both on REST calls **and inside outbox events**, so a trace crosses the asynchronous hop.
- Logs carry `trace_id`, `request_id`, `user_id` (hashed where personal data rules require it), `service` and `route`.

**Alerts:**
- error rate and p95 per route;
- outbox and job lag;
- failed jobs;
- socket count;
- DB connections;
- Redis memory;
- certificate expiry;
- health-check failures.

---

## 16. Migration roadmap (strangler fig) [R]

**Order:** the least-coupled pieces first. Auth and posts come last because everything depends on them. This differs from the order in the brief, for the reasons in sections 3.2 and 6.

| Step | What | Boundary | API compatibility | Data | Deploy and rollback | Tests |
|---|---|---|---|---|---|---|
| 0 | **Prerequisites** in the monolith | n/a | No change | No change | As today | CI |
| | | | | | | |
| | 1. Restructure (`docs/architecture/final-repository-structure.md`). 2. Generic outbox table. 3. Lock the three sweeps. 4. Shutdown hooks and `/ready`. 5. OpenTelemetry and request IDs. 6. RS256 + JWKS issuance, accepting HS256 during the transition. 7. Shared `security`/`database` libraries. 8. Object storage for uploads. | | | | | |
| 1 | **Gateway routing in place** | Caddy routes `/*` → monolith (no behaviour change), plus health checks, request IDs and size limits | Identical | None | Caddyfile revert | Smoke tests of every route |
| 2 | **Workers** as a separate deployment of the same code (`worker.ts`) | Email, alerts, fan-out, sweeps | None | Same DB | Scale to 0 to roll back; the monolith can re-enable its loops | Job lag, duplicate-run tests |
| 3 | **Realtime / notifications** | `/socket.io`, `/api/notifications/*`, Mongo store | Same paths | Mongo already isolated | Route back to the monolith in Caddy | Socket and auth tests, cross-replica fan-out |
| 4 | **Media** | Upload, scan, serve | Same paths | Files to object storage (copy, then switch) | Route back | Upload, size and malware tests |
| 5 | **Search** | `/api/search*` + index | Same paths | Index built from events, Postgres fallback | Route back to the Postgres search | Relevance and privacy filters (private profiles never indexed) |
| 6 | **Credits** | Ledger + balance, idempotent API | `/api/posts/credits/history` aliased | Ledger tables move to the credits schema | Feature flag; the monolith path stays | Money tests: double submit, replay, crash mid-transaction |
| 7 | **Network, organisation / org-people, profile** | One at a time | Old paths kept | Schema per service; User split by column group | Route back | Contract tests per API |
| 8 | **Posts + feed** | Posts writes, feed read model | Same paths | Events `post.*` | Route back | Load tests on the feed |
| 9 | **Auth** | Token issuance, sessions, devices, OTP | `/api/auth/*`, cookie path unchanged | Identity columns | Dual-issue period | Full sign-in matrix, revocation latency |
| 10 | **Messaging** | Greenfield service | New `/api/messaging/*` | Its own store (decide by ADR) | New | New |

**Hardest dependencies:** registration → credits, notifications, organisation; publish → credits, alerts, fan-out; account deletion → everything; the User table shared by 12 folders.

---

## 17. Risks and blockers

| # | Risk or blocker | Severity |
|---|---|---|
| 1 | Running more than one replica before the three unlocked sweeps, Socket.IO stickiness and local-disk uploads are fixed | High |
| 2 | Extracting auth first puts a network call or a shared secret on every request | High |
| 3 | Money (credit) writes split across services without idempotency | High |
| 4 | Renaming public paths (`/api/relationships` → `/api/network`) breaks the web app and any cached clients | Medium |
| 5 | Mongo standalone: no HA, no change streams | Medium |
| 6 | No metrics, so no basis for sizing or SLOs | Medium |
| 7 | Secrets in a file on one VM | Medium |
| 8 | Restructuring and extraction at the same time: conflicts and double work. **Restructure first.** | Medium |
| 9 | Kong OSS packaging/licensing changes [A] | Low–Medium |

---

## 18. Missing information (needed from the project owner)

**Traffic and availability:**
- Expected launch traffic and 12-month growth.
- Availability target (SLO) and RTO/RPO.

**Infrastructure and budget:**
- Cloud provider, region, data-residency needs (DPDP), and budget.
- Production topology (separate from staging?).

**Team and process:**
- Team size and who owns which service.
- How often you expect to deploy.

**Product:**
- Third-party API consumers? These drive the gateway choice.
- Messaging scope: 1:1 only or groups, attachments, read receipts, history retention.
- Search scope: people only or posts and organisations; the language and Indic-script requirements.

---

## 19. Prioritised decision questionnaire

Each row is a decision: why it matters, the options, the trade-offs, my recommendation, and when it must be decided.

### A. Gateway

| Question | Why it matters | Options | Trade-offs | Recommendation | When |
|---|---|---|---|---|---|
| A1. Gateway architecture? | Every request passes through it | Caddy only / Caddy + Kong / cloud LB + Kong / Kubernetes Gateway API | Kong adds plugins and a hop; Caddy is already running | **Caddy only now; Gateway API when on Kubernetes; Kong only for third-party API consumers** | **Now** |
| A2. Keep Caddy? | TLS and edge | Keep / replace | Replacing costs work for no gain | **Keep** | Now |
| A3. Is Nginx necessary? | Avoid duplicate proxies | Add / skip | Nginx duplicates Caddy; the useful extras are paid | **Skip** | Now |
| A4. Any Kong Enterprise features needed (OIDC, JWKS, advanced rate limits)? | Licence cost | Yes / no | | **No.** JWKS and sessions handled in services | Defer |
| A5. Put Cloudflare in front? | DDoS/WAF (audit F7) | Yes / no | DNS move; real client IPs then come from Cloudflare headers | **Yes, before public launch** | Before launch |

### B. Microservices

| Question | Why it matters | Options | Recommendation | When |
|---|---|---|---|---|
| B1. Which modules must become separate services? | Scope and cost | All 11 / only those with distinct scaling or ownership | **Workers, realtime/notifications, media, search, credits first.** The others stay in the monolith until measured. | **Now** |
| B2. Extraction order? | Risk | Auth-first (brief) / least-coupled-first | **Least-coupled first; auth last** (section 16) | **Now** |
| B3. Which modules stay together? | Avoid chatty services | | **posts + feed + attachments; organisation + org-people + institutions (a schema split later); auth + session + OTP + devices** | Now |
| B4. Restructure before extraction? | Double work | Restructure first / in parallel | **Restructure first** | **Now** |

### C. Authentication

| Question | Recommendation | When |
|---|---|---|
| C1. Token signing | **RS256 or EdDSA + JWKS**, rotated; HS256 accepted during the transition | Before the first extraction |
| C2. Gateway validation? | Optional pre-filter; **services always validate** | Defer |
| C3. Internal service auth | **Service JWTs (aud/sub) now, mTLS with Kubernetes/mesh later** | Before the first extraction |
| C4. Session and revocation | **Keep Redis sessions as the source of truth, read directly through the shared library**; short access-token lifetime | Now |
| C5. Admin protection | Separate pool, IP allowlist/VPN, MFA | Before production |

### D. Communication

| Question | Recommendation | When |
|---|---|---|
| D1. REST or events? | REST for queries and money; events for reactions (section 10) | Now |
| D2. Broker? | **None at first: the Postgres outbox the repo already uses.** NATS JetStream or RabbitMQ when two or more services must consume the same events. Not Kafka. | Defer |
| D3. Who owns each event? | The service that owns the data emits it; the schema is versioned in `libs/contracts` | With the first event |

### E. Database

| Question | Recommendation | When |
|---|---|---|
| E1. Shared cluster or separate DBs? | **One cluster, schema per service, role per service**; separate servers only when measured | Now (direction) |
| E2. Ownership | `database/ownership.md`; split the User table by column group | Now |
| E3. Migrations | Per-service, expand/contract, run as a pre-deploy job | With the first schema split |

### F. Infrastructure

| Question | Recommendation | When |
|---|---|---|
| F1. Compose or Kubernetes? | **Compose for staging now; managed Kubernetes for production** | Production decision before launch |
| F2. HA requirements | Tied to the SLO (G3) | Before launch |
| F3. Staging and production topology | Separate production with managed Postgres/Redis/Mongo and object storage | Before launch |

### G. Scale (answers needed; no defaults assumed)

**G1.** Expected launch traffic.
**G2.** 12-month growth.
**G3.** Availability target.
**G4.** RTO/RPO.
**G5.** Deployment frequency.

All five are **mandatory before sizing production**.

### H. Operations

| Question | Recommendation | When |
|---|---|---|
| H1. Monitoring/logging stack | OpenTelemetry + Prometheus + Grafana + Loki + Tempo, Sentry/GlitchTip | Step 0 |
| H2. CI/CD | One pipeline per service (path filters), same SHA image tags | With the first extraction |
| H3. Secrets | Cloud secret manager or Vault | Before production |
| H4. Backup/DR | Managed point-in-time recovery for Postgres, Mongo snapshots, object-storage versioning; restore drill | Before production |

---

## Closing summary

### A. What we already have [V]

- Caddy edge with automatic TLS.
- One NestJS 12 modular monolith with a clear module list.
- Server-side sessions in Redis.
- RBAC guards, per-user rate limits and audit logging.
- A Socket.IO gateway with a Redis adapter.
- Outbox and job tables with `SKIP LOCKED` workers.
- Postgres `LISTEN/NOTIFY`.
- `/health` with dependency checks.
- SHA-tagged images and a scripted deploy with migrations.
- The security audit.

### B. What we need to change [R]

- **Lock the three sweeps.** Add shutdown hooks and `/ready`.
- **Move cross-module writes behind outbox events:** credits, alert jobs, fan-out jobs, affiliation sync, account deletion.
- **Switch to asymmetric JWT signing with JWKS.**
- **Move uploads to object storage.**
- **Run Mongo as a replica set.**
- **Move secrets out of the VM `.env`.**
- **Keep public API paths** and add aliases instead of renaming.

### C. What we need to introduce [R]

- Path routing and health checks in Caddy.
- Request IDs and OpenTelemetry tracing, plus Prometheus, Grafana and Loki.
- Shared `security`, `database` and `contracts` libraries.
- A generic outbox dispatcher.
- Service-to-service tokens.
- PgBouncer.
- **Later:** a broker (NATS or RabbitMQ), Meilisearch, a Kubernetes Gateway API, Cloudflare.

### D. Decisions that need the project owner's approval

- **A1–A5:** gateway choice, keep Caddy, skip Nginx, no Kong Enterprise, Cloudflare.
- **B1–B4:** which services and in what order; restructure first.
- **C1, C3, C4:** token signing, service authentication, session model.
- **D2:** broker timing.
- **E1:** database strategy.
- **F1:** orchestration.
- **G1–G5:** the scale and SLO numbers.
- **H3–H4:** secrets and DR.

### E. Recommended implementation sequence

1. Finish the repository restructure.
2. Step-0 prerequisites: locks, outbox, observability, JWKS, shared libraries, object storage.
3. Caddy routes everything to the monolith, with health checks and request IDs.
4. Workers as their own deployment.
5. Realtime/notifications.
6. Media.
7. Search (Meilisearch from events).
8. Credits.
9. Network, organisation and profile.
10. Posts and feed.
11. Auth.
12. Messaging as a new service.
13. Production on managed Kubernetes when the G-answers justify it.
