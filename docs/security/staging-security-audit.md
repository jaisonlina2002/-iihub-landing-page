# Staging security audit (10 Nov 2026)

> **Applies to the old Google Cloud VM.** Staging moved to the Hostinger server on
> 20 Nov 2026 (key-only SSH, firewall on 22/80/443, fail2ban, role-based access,
> API gateway, isolated CI runner: `infra/server/README.md`). A fresh audit of the
> Hostinger server is still to do.

Scope: `https://staging.i2hub.in` (frontend) and `https://api-staging.i2hub.in`
(API). Everything below was inspected, not assumed: DNS, open ports, TLS,
response headers and CORS were checked from the public internet with
non-destructive requests; the proxy, Compose and application code were read
from the repo. The VM itself (firewall rules, `docker ps`, `ss -tlnp`) was not
logged into: that needs the owner's SSH or `gcloud` access (see section 9).

Status words: **Fixed (local)** = changed and tested in the working tree, not
yet deployed. **OK** = verified secure as it is. **Open** = needs a decision or
access I do not have.

## 1. Current architecture

```
Browser ──HTTPS──► staging.i2hub.in ─┐
        └─HTTPS──► api-staging.i2hub.in ─┤  8.234.127.87 (Google Cloud Compute Engine, Mumbai)
                                          ▼
                              Caddy 2 (ports 80/443, Let's Encrypt)
                               ├─► web:3000              (Next.js 14, standalone)
                               └─► identity-access:4000  (NestJS API + Socket.IO)
                                        ├─► postgres:5432  (Postgres 16)
                                        ├─► redis:6379     (Redis 7, password)
                                        └─► mongo:27017    (Mongo 7, root auth; health check only)
                              private Docker network `i2hub-net`; media on /srv/media
```

- DNS: GoDaddy (`ns13/ns14.domaincontrol.com`). **No Cloudflare, CDN or WAF** in
  front; responses come straight from Caddy.
- The browser calls the API directly at `https://api-staging.i2hub.in`
  (baked into the web bundle as `NEXT_PUBLIC_API_URL`). This stays: the API must
  be reachable from users' browsers.

## 2. Publicly exposed ports and services

TCP connect test from the internet against 8.234.127.87:

| Port | State | Service |
|---|---|---|
| 22 | **open** | SSH, key-only (`Permission denied (publickey)`; no password auth) |
| 80 | open | Caddy: 308 redirect to HTTPS only |
| 443 | open | Caddy: both hostnames |
| 3000, 3001, 3100, 4000, 4100 | closed | app ports not published |
| 5432, 6379, 27017, 8108 | closed | Postgres, Redis, Mongo, Typesense not published |
| 2375, 2376, 8080, 8443, 9000, 9090, 9100 | closed | no Docker API, admin or metrics ports |

Compose confirms it: only `caddy` has `ports:`; the databases publish none.

## 3. Findings

| # | Severity | Finding | Status |
|---|---|---|---|
| F1 | **High** | Socket.IO accepted **any** origin (`cors: { origin: true, credentials: true }`) and had no origin check on the WebSocket upgrade. A page on another site could open a socket with credentials; for any other `*.i2hub.in` page (same-site) the browser would attach the session cookie. Verified live: the handshake from `https://evil.example` returned 200 and echoed the origin. | **Fixed (local)** |
| F2 | Medium | Uploads (up to 50 MB each, written to disk before the scan) had only the general 300 requests/min per-user limit. | **Fixed (local)**: 20/min and 200/day per person, checked before the file is read |
| F3 | Medium | Public `GET /health` listed the databases behind the API and their response times. | **Fixed (local)**: production answers only `service`, `status`, `timestamp`; failures are logged |
| F4 | Medium | Staging can be indexed by search engines (no `noindex`, no `robots.txt`). | **Fixed (local)**: `X-Robots-Tag: noindex, nofollow` on both hosts |
| F5 | Low | `Via: 1.1 Caddy` names the proxy. | **Fixed (local)**: header removed |
| F6 | Medium | SSH (22) is open to the whole internet (keys only). | **Open**: restrict in the GCP firewall (section 9) |
| F7 | Medium | No WAF/CDN; DDoS and bot protection rely on the app's rate limits. | **Open**: recommended Cloudflare setup (section 5) |
| F8 | Medium | The API connects to Postgres as the database owner (`POSTGRES_USER`), not a least-privilege role. | **Open** (section 7) |
| F9 | Low | Frontend CSP has no `script-src` (only `object-src`, `base-uri`, `frame-ancestors`); needs nonces to tighten safely. | **Open** |
| F10 | Low | An open socket is not closed when its session is revoked or signs out; it keeps receiving that person's own notifications until it disconnects. | **Open** |
| F11 | Low | Platform-admin sign-in (`/api/platform/login`) is reachable from the internet (rate-limited; separate admin token). | **Open**: IP allowlist or MFA (section 6) |
| F12 | Low | No CAA record for `i2hub.in`. | **Open** |
| F13 | Info | `GET /` answers `Hello World!` (Nest starter text). | Open (cosmetic) |

## 4. Changes implemented (working tree, not committed or deployed)

| File | Change |
|---|---|
| `src/common/cors-origins.ts` (new) | One origin allowlist from `CORS_ORIGINS`, exact match; read per request. Used by the REST API and Socket.IO. |
| `src/main.ts` | REST CORS reads the shared allowlist (behaviour unchanged). |
| `src/notifications/notifications.gateway.ts` | Socket.IO `cors.origin` uses the allowlist; new `allowRequest` rejects a WebSocket upgrade from an unlisted origin. |
| `src/post/attachments/upload-rate-limit.guard.ts` (new), `post-attachments.controller.ts`, `post.module.ts`, `rate-limit.constants.ts`, `rate-limit.service.ts` | Upload limit 20/min + 200/day per person, 429 with `Retry-After`, enforced before multer writes the file. |
| `src/health/health.controller.ts` | Production `/health` body is status only; degraded dependencies are logged. |
| `infra/proxy/Caddyfile` | `X-Robots-Tag: noindex, nofollow` and `-Via` on both hosts. Both hosts stay public. |

Tests: `cors-origins.spec` 4/4, `upload-rate-limit.guard.spec` 3/3,
`health.controller.spec` 4/4, `rate-limit.service.spec` 9/9,
`notifications.gateway.spec` 4/4; `tsc` and `oxlint --deny-warnings` clean;
Caddyfile validated with `caddy:2-alpine`. Live check on the local API: a
foreign-origin socket handshake now gets **403**, a foreign-origin WebSocket
upgrade is **refused (400)**, the real frontend still upgrades (**101**), and
REST CORS for the frontend is unchanged.

To reach staging these need a commit, `development`, and a staging deploy
(each with your go-ahead). No DNS, firewall or VM setting was changed.

## 5. Firewall and WAF

**Current:** no WAF or CDN. The GCP firewall was not inspected (no access);
from outside only 22/80/443 answer.

**Recommended GCP firewall** (run by the project owner, after checking with
`gcloud compute firewall-rules list --format="table(name,direction,sourceRanges.list(),allowed[].map().firewall_rule().list())"`):
- 80, 443 from `0.0.0.0/0` (80 only redirects).
- 22 only from Google IAP (`35.235.240.0/20`, then `gcloud compute ssh --tunnel-through-iap`) or named team IPs. The deploy workflow's SSH source must be allowed too: use IAP from the runner, or a self-hosted runner, before removing 22 from the internet.
- Deny everything else (the default).

**Recommended Cloudflare setup (not applied; it needs a DNS change):**
1. Add `i2hub.in` to Cloudflare and switch the nameservers at GoDaddy, or proxy only the two staging records.
2. SSL/TLS **Full (strict)**; keep Caddy's Let's Encrypt certificates, or use a Cloudflare Origin certificate. Then allow 443 on the VM only from [Cloudflare's IP ranges](https://www.cloudflare.com/ips/) so nobody can bypass the WAF.
3. WAF: Cloudflare Managed Ruleset + OWASP core ruleset in **log** mode first, then block.
4. Rate-limit rules (on top of the app's own):
   `POST /api/auth/login`, `/api/auth/org/login`, `/api/platform/login`: 20/min per IP, then managed challenge.
   `POST /api/auth/forgot-password`, `/api/auth/otp/resend`: 10/min per IP.
   `POST /api/posts/*/attachments`: 30/min per IP.
5. **Skip** challenges and Bot Fight Mode for `/socket.io/*`, `/api/auth/callback` and `/api/*` XHR traffic (a JS challenge breaks API calls and sockets). Use Super Bot Fight Mode rules scoped to `staging.i2hub.in` pages only.
6. A custom rule restricting `/api/platform/*` to team IPs (see F11).

## 6. CORS and authentication

| Check | Result |
|---|---|
| Allowed origin | Only `https://staging.i2hub.in` gets `Access-Control-Allow-Origin` (exact match) |
| `evil.example`, `staging.i2hub.in.evil.example`, `null` | No `Access-Control-Allow-Origin` (rejected) |
| Wildcard with credentials | Not used |
| Methods / headers | `GET,POST,PUT,PATCH,DELETE,OPTIONS`; `Content-Type,Accept,Authorization` |
| Preflight | 204 with the right headers for the frontend; no allow-origin for others |
| Socket.IO origins | Was: any origin (F1). Now (local): same allowlist, upgrade checked too |
| Sessions | httpOnly cookies, `SameSite=Lax`, `Secure` in production, host-only, `Path=/`; access token 30 min; Redis sessions (max 3, idle 1 h, absolute 7 d) |
| Auth on routes | Global `SessionGuard`; only sign-in/up, OTP, reset, Google, health, unsubscribe and post types are public. Admin routes need a separate platform-admin token (`@PlatformAdmin`) |
| Forged / invalid tokens | Garbage Bearer, `alg=none` JWT, garbage cookie: all **401**; forged user token on admin route: **401** |
| Input | Global `ValidationPipe` with `whitelist` + `forbidNonWhitelisted`: `"role":"admin"` in a login body is refused (400) |
| CSRF | Cookies are `SameSite=Lax`, the API takes JSON only, and CORS is strict, so a cross-site form cannot act. Note: every `*.i2hub.in` subdomain is same-site, so never host user content on a subdomain of `i2hub.in` |
| Brute force | Per-account login bucket + 15-minute lockout after failed attempts; OTP 5-wrong-code lockout; reset codes share the OTP bucket |

IDOR: covered by the existing suites (ownership checks return 404 for another
person's notification, post, draft, attachment, alert; the privacy-leak spec
9/9). Not re-run against staging in this audit (needs two test accounts).

## 7. Database and Redis exposure

- Postgres, Redis, Mongo: **not reachable from the internet** (ports closed; no `ports:` in Compose); only on `i2hub-net`.
- Redis: `--requirepass`; app uses `REDIS_PASSWORD`. No API exposes Redis commands.
- Mongo: root user/password; the API only probes its port for `/health`.
- Credentials: only in `~/i2hub-staging/.env` on the VM; required (`:?`) in Compose.
- **F8:** create an app role with only `SELECT/INSERT/UPDATE/DELETE` on the schema (no `CREATE`, no superuser) and keep the owner for migrations (`migrate deploy` runs as the owner in the deploy job).
- TLS to the database: not needed while it stays on the private Docker network; required if it ever moves to Cloud SQL or another host.
- Backups: not reviewed here; `docs/runbooks/deployment-rollback.md` still lists "confirm the backup schedule" as open.

## 8. Secrets and environment variables

- Frontend bundle (19 JS chunks from `/`, `/login`, `/signup`, `/feed`): **no secrets**. Only `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_API_TIMEOUT_MS`, `NEXT_PUBLIC_TOPUP_ROUTE` and UI text. Source maps are not served (404).
- `NEXT_PUBLIC_*` build args in `deploy.yml`: API URL, app env, test email domains, credit-check switch. None secret.
- Git history: **no `.env` file ever committed**; only the three `.env.example` files are tracked. The secret-looking values in history are CI-only (`ci-only-jwt-secret-not-used-in-any-real-environment`) and test fixtures (`raw-key-value`, `Zoho abc`). Nothing to rotate on that account.
- Logs: the API logs no tokens, passwords or cookies in the paths checked; `/health` no longer returns error text in production.

## 9. Security test results (non-destructive, 10 Nov 2026)

| Test | Target | Result |
|---|---|---|
| Unauthenticated access to protected routes | staging | 401 on `/api/feed`, `/api/auth/me`, `/api/notifications`, `/api/search`, `/api/people/*` |
| Admin routes without / with forged token | staging | 401 |
| Invalid and `alg=none` tokens | staging | 401 |
| CORS bypass (foreign, lookalike, `null`) | staging | rejected |
| Socket.IO foreign origin | staging | **accepted (F1)**; local after fix: 403 polling / refused upgrade |
| SQL-style input | staging | 400 (unknown params refused) |
| Unknown / privilege fields in body | staging | 400 |
| Path traversal in attachment route | staging | 401 before any handler |
| Public DB / Redis / Mongo / Docker ports | staging | closed |
| Old TLS (1.0, 1.1) | staging | refused |
| HTTP → HTTPS | staging | 308 on both hosts |
| Secrets in frontend bundle / source maps | staging | none / 404 |
| Brute force, rate-limit bypass | code | per-account buckets keyed on the identifier; org and platform logins share the login bucket (path match) |
| Upload limit | local | 429 + `Retry-After` before the file is read (unit) |

Not run: XSS and IDOR against live staging (need test accounts and a real browser), upload of malicious files (no scanner yet), anything destructive.

**Not inspected (needs the VM owner):** GCP firewall rules, `docker ps`, `ss -tlnp` on the VM, unattended-upgrades, SSH `PermitRootLogin`, the `.env` permissions (`chmod 600`).

## 10. Logging and monitoring

- Sign-ins, failures and sign-outs are written to `audit_log` with IP and browser; state changes (connections, preferences, mark-all-read) are audited.
- Missing: an alert on repeated failures, a log line for repeated 429s per key, uptime and resource alerts (CPU, RAM, disk on the 4 GB VM and `/srv/media`). Recommended: Google Cloud Ops Agent + uptime check on both hosts, and log-based alerts on `health.degraded` and bursts of 401/429.

## 11. Remaining risks (in order)

1. F1 to F5 are fixed only in the working tree; staging keeps the open socket origin until deployed.
2. SSH open to the internet (F6).
3. No WAF/CDN (F7).
4. Owner-level database credentials in the app (F8).
5. Uploads live on the VM disk without a malware scanner (engineering baseline P0-1).
6. No security alerting (section 10).
7. Weak frontend CSP (F9); sockets survive revocation (F10); admin sign-in reachable (F11).

## 12. Recommended production configuration

- Cloudflare (or Cloud Armor) in front of both hosts; origin accepts 443 from the edge only; SSH via IAP only.
- Separate production VM or managed services: Cloud SQL (private IP, TLS, automated backups, least-privilege app role), Memorystore for Redis (private), object storage (GCS) for uploads with a malware scan before release.
- `CORS_ORIGINS=https://i2hub.in` (exact production origins only); `NODE_ENV=production`, `APP_ENV=production`, no `TEST_EMAIL_DOMAINS`, `SIGNUP_CREDITS` off.
- Secrets in Secret Manager, not a `.env` on disk; rotate JWT and CPaaS secrets on any staff change.
- HSTS with `preload` once every subdomain serves HTTPS; CAA record allowing only the CA in use.
- Frontend CSP with nonces (`script-src 'nonce-…' 'strict-dynamic'`), tested on every page.
- Platform-admin routes behind an IP allowlist plus MFA.
- Alerting on auth failures, 429 bursts, health and disk.
