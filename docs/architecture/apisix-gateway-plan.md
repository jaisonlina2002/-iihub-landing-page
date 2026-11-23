# I2HUB: Apache APISIX as the API Gateway

| | |
|---|---|
| Date | 16 Nov 2026 |
| Asked by | PM: "Can we implement APISIX?" |
| Status | **Steps 1–3 done (20–21 Nov 2026):** APISIX 3.20 standalone runs on staging in front of `core` (`infra/gateway`), with CI checks. Still to do: token check with RS256/JWKS (step 4), limits and observability (step 5). |
| Related | `docs/architecture/system-design.md` (services, routes, auth), `api-gateway-microservices-discovery.md` (research report, removed 21 Nov 2026; still in git history) |
| Version referred to | Apache APISIX **3.19.0** (released 28 Sep 2026). APISIX Ingress Controller **2.0** (Dec 2025). |

**Evidence labels**

- **[V]** Checked in the repo or in APISIX documentation.
- **[A]** Assumption to confirm.

---

## 1. What changes

| | Today | With APISIX |
|---|---|---|
| Edge | Caddy: HTTPS, then the API container | Caddy: HTTPS, then **APISIX**, then the services |
| Routing | One host to one container | Path-based, one upstream per service (`system-design.md` §5) |
| Auth check | Every request checked inside NestJS: JWT + Redis session | APISIX checks the JWT signature first. Services still check the Redis session and permissions. |
| Rate limits | Inside NestJS (per user, per IP) | Broad limits in APISIX, shared through Redis. Fine-grained per-action limits stay in the services. |
| Metrics, tracing | Nest `Logger`, Caddy access log | APISIX Prometheus, OpenTelemetry, request IDs, plus the service logs |

```text
Browser
  → Cloudflare (WAF, DDoS)
  → Caddy (HTTPS, certificates)
  → APISIX (routes, JWT check, limits, CORS, request ID, WebSocket, size limits)
  → identity / profile / post / … (13 services)
```

---

## 2. Deployment mode

APISIX can run in three ways [V: APISIX deployment modes docs]:

| Mode | How config is stored | Fits I2HUB |
|---|---|---|
| **Standalone (file)** | `apisix.yaml` in git, loaded at start and on change. No etcd. Admin API off. | Local, staging, and the first production release |
| Standalone (API-driven, 3.13+) | In memory, pushed through `/apisix/admin/configs` | CI pushes config without restart |
| Traditional / decoupled | etcd cluster; control plane + data planes | Many gateway nodes managed centrally; needs a 3-node etcd cluster |
| Kubernetes | APISIX Ingress Controller 2.0, Gateway API resources | Production on Kubernetes |

**Plan:**
1. **Local and staging:** standalone file mode, with config kept in git at `infra/gateway/apisix.yaml`.
2. **Production on Kubernetes:** the Ingress Controller with Gateway API.

---

## 3. Routes and plugins

The routes below are today's public paths. Upstreams point at the one current API until each service is carved out; then only the upstream changes.

| Route group | Paths | Plugins |
|---|---|---|
| Public auth | `/api/auth/login`, `register`, `otp/*`, `refresh`, `logout`, `forgot-password`, `reset-password`, `google*`, `callback`, `domain-status` | `limit-count` (per IP, Redis), `cors`, `request-id` |
| Public pages | `/api/pages/*` (public org and institution pages), `/api/notifications/unsubscribe` | `limit-count` (per IP), `cors`, `proxy-cache` (short) |
| Signed-in API | every other `/api/*` | `cookie-to-bearer` (§4), `openid-connect` (`bearer_only`, `use_jwks`), `limit-count` (per user, Redis), `cors`, `request-id` |
| Uploads | `/api/posts/:postId/attachments/*`, later `/api/files/*` | as signed-in, plus `client-control` `max_body_size` 50 MB (matches `attachment-policy.ts` `MAX_BYTES`), longer timeout |
| Live updates | `/socket.io/*` | `enable_websocket: true`, long read timeout, sticky upstream (§5) |
| Admin | `/api/platform/*` | separate host, `ip-restriction` (office/VPN), `openid-connect` |
| Health | `/health` | `ip-restriction` (internal only) |
| Internal | `/internal/*` | **no route**: never reachable from outside |

**On every route:**
- `prometheus` and `opentelemetry` for metrics and traces.
- A logger: `loki-logger` or `http-logger`.
- `response-rewrite` to drop `Server`/`Via` headers.

### Example `infra/gateway/apisix.yaml` (standalone)

```yaml
upstreams:
  - id: api                      # today: the one API; later one upstream per service
    type: roundrobin
    nodes:
      "identity-access:4000": 1
    checks:
      active:
        http_path: /health
        healthy:   { interval: 5, successes: 2 }
        unhealthy: { interval: 5, http_failures: 3 }

routes:
  - id: auth-public
    uris: ["/api/auth/login", "/api/auth/register", "/api/auth/refresh", "/api/auth/otp/*"]
    upstream_id: api
    plugins:
      limit-count: { count: 20, time_window: 60, key_type: var, key: remote_addr,
                     policy: redis, redis_host: redis, redis_password: "$ENV://REDIS_PASSWORD" }
      cors: { allow_origins: "https://staging.i2hub.in", allow_credential: true }
      request-id: { header_name: X-Request-ID }

  - id: socket
    uri: /socket.io/*
    upstream_id: api
    enable_websocket: true

  - id: api-signed-in
    uri: /api/*
    priority: -1                 # matched after the specific routes above
    upstream_id: api
    plugins:
      openid-connect: { bearer_only: true, use_jwks: true,
                        discovery: "http://identity-access:4000/.well-known/openid-configuration" }
      cors: { allow_origins: "https://staging.i2hub.in", allow_credential: true }
      request-id: { header_name: X-Request-ID }
#END
```

`#END` closes a standalone file; APISIX loads the file only when that line is present.

The numbers are examples. Real limits come from today's `rate-limit` settings.

---

## 4. Authentication: what APISIX can and cannot do here

1. **The token needs public keys.**
   - Today identity signs with HS256 and a shared secret [V: `jwt.config.ts`].
   - APISIX `openid-connect` with `use_jwks` needs **RS256/EdDSA** and a JWKS endpoint.
   - So identity must publish `/.well-known/jwks.json` and an OpenID discovery document, and accept both algorithms during the switch. This is already step 3 of `system-design.md` §13.
2. **The browser sends the token in a cookie,** not an `Authorization` header [V: `session.guard.ts`].
   - `openid-connect` reads the header.
   - A small custom step (`serverless-pre-function` or a 20-line Lua plugin) copies the access-token cookie into `Authorization: Bearer` before the check.
3. **Logout and Terminate must still take effect at once.**
   - Local JWKS checks cannot see a revoked session until the token expires [V: APISIX openid-connect docs].
   - So **services keep the Redis session check** (`libs/security`). APISIX only rejects bad or expired tokens early.
   - The other option is a custom Lua plugin that reads `session:<userId>` from Redis in APISIX. It is faster, but it is Lua code the team would own.
4. **Public routes** come from today's `@Public()` list. It is kept in one file and checked in CI, so a new public route cannot be missed.

---

## 5. Socket.IO through APISIX

- **WebSocket:** works with `enable_websocket: true` on the route.
- **The web client also allows long-polling** [V: `useNotificationsSocket.ts` `transports: ['websocket','polling']`].
  - With 2+ backend replicas, polling requests must reach the same replica.
  - **Option A:** make the client WebSocket-only. One line in the web app; no gateway stickiness is needed.
  - **Option B:** keep polling and use a sticky upstream (`chash` on a cookie).
- **Timeouts:** the read timeout must be longer than the Socket.IO ping interval.
- **Live-push check:** the 14 Nov "signed out at once" fix and TC_NOTIF_004 live push must be re-tested through APISIX.

---

## 6. CORS and security headers

- **CORS:** today `main.ts` sets it. Set it **in one place only** (APISIX), or browsers can receive duplicate `Access-Control-*` headers.
- **Security headers:** HSTS, CSP, nosniff and frame headers stay in `main.ts` per service, as now.
- **Caddy:** keeps `X-Robots-Tag` on staging.

---

## 7. Implementation steps

| # | Step | Work | Check before the next step | Undo |
|---|---|---|---|---|
| 0 | Decisions | WebSocket-only or sticky polling; CORS owner; Redis check in services or Lua; who maintains gateway config | Written down | n/a |
| 1 | **Local** | Add `apisix` (3.19.x, standalone) to `docker-compose.yml`; `infra/gateway/apisix.yaml` with all routes pointing at the current API; web app calls through APISIX | Every page works locally: sign-in, feed, posting, uploads up to 50 MB, notifications live push, Terminate session | Remove the container |
| 2 | **Config checks in CI** | Validate `apisix.yaml` in CI (`apisix test` / ADC lint); a test that every `@Public()` route has a public gateway route | CI green | Revert commit |
| 3 | **Staging** | Add `apisix` to `docker-compose.staging.yml`; Caddyfile `api` host → `apisix:9080`; secrets from `.env` | Full staging run-through; p95 latency added < 5 ms [A]; logs and metrics visible | Point the Caddyfile back at the API and restart Caddy |
| 4 | **Token keys** | Identity issues RS256 + JWKS + discovery; accepts HS256 for one access-token lifetime; cookie-to-bearer step; `openid-connect` on signed-in routes | Old and new tokens both work during the switch; revoked sessions still rejected by services | Turn the plugin off on the route |
| 5 | **Limits and observability** | `limit-count` with Redis; `prometheus` scraped; `opentelemetry` to the collector; `request-id`; logger | Limits trigger at the set numbers; one request traceable gateway → service | Remove plugins from routes |
| 6 | **Per-service upstreams** | As each service is carved out (`system-design.md` §13 step 5), add its upstream and move its paths | That service's checks on staging | Point paths back to the old upstream |
| 7 | **Production** | Kubernetes: APISIX Ingress Controller 2.0, Gateway API, 2+ gateway pods per zone, HPA, config from git | Load test at the planned peak; failover test | Previous Helm release |

---

## 8. Pros and cons for I2HUB

### Pros

| | Detail |
|---|---|
| Licence | Apache 2.0, run by the Apache Software Foundation. No single company can change the licence of the free edition. |
| Cost | No licence fee. Paid support is optional (API7.ai). |
| Features in the free edition | JWT, OpenID Connect with JWKS, Redis-shared rate limits, active and passive health checks, WebSocket, gRPC, CORS, caching, request size limits, Prometheus, OpenTelemetry, 100+ plugins |
| Config in git | Standalone YAML: no database, Admin API off, every change reviewed in a pull request |
| Changes without restart | Routes and upstreams reload live |
| Kubernetes | Ingress Controller 2.0 with Gateway API |
| Built on NGINX/OpenResty | Same core as NGINX, so speed is similar |
| Active project | Releases 3.16 (Apr), 3.17 (Jun), 3.18 (Aug), 3.19 (Sep 2026) |

### Cons

| | Detail | What we do about it |
|---|---|---|
| No developer portal or API analytics UI in the free edition | Outside developers cannot sign up for API keys; no usage dashboards | Build later, use Grafana for usage, or buy API7 Enterprise |
| Custom plugins are in Lua | The team writes TypeScript | Keep custom logic small (cookie-to-bearer); Go/Java/Python plugin runners or Wasm exist but add latency |
| Our Redis session check is not a built-in plugin | Gateway cannot see logout or Terminate | Services keep the session check (`libs/security`) |
| Token in a cookie | `openid-connect` reads the `Authorization` header | Cookie-to-bearer step before the check |
| Needs RS256 + JWKS | Today's HS256 does not work with JWKS | Identity change; it is in the system design anyway |
| Fast release cycle | Only the newest minor version gets security fixes [V: endoflife.date] | Upgrade about every 2 months; pin versions; test in CI |
| etcd for large clusters | Traditional/decoupled mode needs a 3-node etcd cluster | Standalone or Ingress Controller mode avoids it |
| Dashboard | A separate project; built-in UI status not confirmed for 3.19 | Manage config as files; Grafana for monitoring |
| Socket.IO long-polling | Needs sticky routing with several replicas | WebSocket-only client, or `chash` upstream |
| One more hop | Small extra latency per request | Measure on staging (step 3) |
| Docs and community | Smaller English community than NGINX; some guides are for older versions | Pin docs to 3.19; keep our own runbook in `infra/gateway/README.md` |
| Master doc says Kong | §6.2.2 names Kong / Express | Update the Master doc after PM approval |

---

## 9. Cost per year at average load

The load is the engineering baseline envelope: 100k users, ~200M requests a month.

| Item | Cost |
|---|---|
| Licence | $0 |
| Gateway servers (2–3 across zones) | $3k–$8k |
| Optional paid support (API7.ai) | Quote needed |
| Engineering: cookie step, config, CI checks, upgrades | ~0.25 engineer ongoing (~$10k–$12k, Indian salaries) |
| Developer portal and API analytics, if needed | ~0.5 engineer (~$20k–$25k), or API7 Enterprise |
| **Total without portal** | **~$13k–$20k** |
| **Total with portal** | **~$33k–$45k** |

The same breakdown for Kong and NGINX Plus is on page 5 of `Downloads/I2HUB API and Restructure Plan`.

---

## 10. Open items for PM

1. Live updates: WebSocket-only, or keep long-polling with sticky routing.
2. Outside-developer API keys and portal: needed at launch or later.
3. Paid support from API7.ai: yes or no.
4. Update the Master doc §6.2.2 from Kong to APISIX.

---

Sources:
- [APISIX deployment modes](https://apisix.apache.org/docs/apisix/next/deployment-modes)
- [APISIX 3.16.0 release](https://apisix.apache.org/blog/2026/04/07/release-apache-apisix-3.16.0/)
- [APISIX 3.17.0 release](https://apisix.apache.org/blog/2026/06/15/release-apache-apisix-3.17.0/)
- [APISIX 3.13.0 release (API-driven standalone)](https://apisix.apache.org/blog/2025/06/27/release-apache-apisix-3.13.0/)
- [endoflife.date: Apache APISIX](https://endoflife.date/apache-apisix)
- [APISIX Ingress Controller 2.0](https://apisix.incubator.apache.org/blog/2025/12/19/apisix-ingress-controller-2-0-release/)
- [APISIX openid-connect plugin](https://apisix.apache.org/docs/apisix/plugins/openid-connect/)
- [API7 openid-connect guide](https://docs.api7.ai/apisix/ai-agent-skills/a6-plugin-openid-connect)
