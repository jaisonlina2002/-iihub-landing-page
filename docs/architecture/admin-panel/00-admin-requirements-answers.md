# I2HUB Platform Admin Panel: Requirements Answers (Draft)

**Status:** Proposal. Nothing in this file is approved yet.
**Date:** 24 Nov 2026
**Labels used:**
- **Fact:** found in the repository.
- **Decided:** the product owner's decision.
- **Proposed:** a recommendation waiting for approval.
- **Open:** a question still to answer.

This file answers the requirements questionnaire, groups A to E. When it is approved it becomes the input for
`01-admin-requirements-and-current-state.md` and `02-admin-access-security-and-rbac.md`.

---

## 0. Current state (Fact)

| Area | What exists today | Where |
|---|---|---|
| Admin backend | 4 routes: login, logout, list organisations, decide on an organisation or institution (approve, reject, suspend, reinstate; reject and suspend need a reason). Each decision is audited, sends a notification and writes an outbox event. | `backend/apps/admin-service/platform/` |
| Deployment | Not a separate service. `PlatformModule` loads inside the main backend app, so it runs in the `core` container. | `backend/apps/platform/app.module.ts` |
| Admin frontend | None. No page calls `/api/platform`. | none |
| Admin identity | `platform_admins` table, separate from `users`. Sign-in is email and password (bcrypt). | `database/postgres/baseline/schema.prisma` |
| Admin token | 30-minute JWT with `aud=platform_admin`, in cookie `i2hub_pa` or a Bearer header. Admin status is re-read on every request. | `backend/apps/identity-service/auth/rbac/platform-admin-auth.service.ts` |
| Gaps in admin sign-in | No MFA. No refresh token and no admin session table. Signed with the **same key** as user tokens. The token is also **returned in the response body** (conflicts with AGENTS.md rule 8). No admin-specific login rate limit. Admins created only through `seed.sql`. | as above |
| Roles | `platform_admins.role` allows only `super_admin`. No permissions table. `users.account_type` reserves an unused `platform_admin` value. | schema, migrations |
| Audit | One shared `audit_log` table: actor and actor type, action, target, old and new values, IP, browser, session id. Only 5 admin action types. No reason field, request id or environment field. No audit of sensitive reads. No protection against edits or deletion found in the code. | `backend/libs/audit/audit.service.ts` |
| Network exposure | `/api/platform/*` is reachable on the **public API host**: the gateway catch-all route sends it to `core`, and Caddy has no admin rule. The system design plans a separate admin host behind a VPN with MFA; it isn't built. | `infra/gateway/apisix.yaml`, `infra/proxy/Caddyfile`, `docs/architecture/system-design.md` §4.11 |
| Users | `account_state` includes `suspended` and `deactivated`, but no admin endpoint changes it. | migrations |
| Reports and moderation | None. | none |
| Messaging | Frontend components and a spec only. No backend. | `frontend/web/src/features/messaging`, `docs/direct-messaging-spec.md` |
| Support and grievance | None. Listed as a gap in the legal baseline. | `docs/legal/india-privacy-baseline.md` |
| Background work | Postgres job tables (`email_outbox`, `event_outbox`, scan queues, `search_index_dlq`), NATS and Redis. Run by the `async` role. | `backend/libs/events`, schema |
| Monitoring | `/metrics` (prom-client) on an internal port, a health route, and the `i2hub-alert` email timer. No Prometheus or Grafana deployed. | `backend/libs/metrics`, `infra/server/` |
| Infrastructure | Staging only, on Hostinger KVM 4: Caddy → APISIX → web and core. No production environment yet. | `infra/` |

---

## A. Admin access and security (Proposed)

| # | Question | Answer |
|---|---|---|
| A1 | Production access path | **WireGuard VPN only** for the admin host, with MFA inside it. It's free, has no third-party dependency and matches the system design. A zero-trust proxy (Pomerium, Cloudflare Access) is the alternative if admins can't run a VPN client. |
| A2 | Separate admin identity | **Yes, in our own backend.** Keep `platform_admins`, add MFA and passkeys. Use a separate signing key and audience for admin tokens. Keycloak (about 1 GB RAM, its own upgrades) only if single sign-on across many internal tools is needed later. |
| A3 | MFA | A **passkey or an authenticator app (TOTP)** is required for everyone. **Passkeys or hardware keys** are required for Super Admins. No email or SMS codes for admins. |
| A4 | Mobile | **Read-only on phones.** Actions only from a laptop on the VPN. |
| A5 | Session length | Sign-out after **15 minutes idle**, **8 hours at most**. Sessions are held on the server, so each one can be ended. Cookies are HttpOnly, Secure and SameSite=Strict, and the token is never sent in a response body. |
| A6 | Re-authentication | A fresh MFA check (valid **5 minutes**) before every sensitive action (see B5). |
| A7 | Emergency access | **2 sealed break-glass accounts** with hardware keys, stored offline. Using one alerts every Super Admin and needs a written review within **48 hours**. |
| A8 | Hiding the URL | Not counted as security. The admin host is unreachable without the VPN, and every request is still checked for sign-in and permission. |

```mermaid
flowchart LR
  A[Admin laptop] -->|WireGuard| VPN[WireGuard on host]
  VPN --> P[Caddy: admin host, VPN addresses only]
  P --> G[APISIX: /api/admin/* route]
  G --> W[admin-web: Next.js]
  G --> API[Admin API: admin-service]
  API -->|calls owning service functions| S[identity / profile / org / post / media ...]
  API --> AU[(admin schema: sessions, audit, approvals)]
  X[Public internet] -. blocked .-> P
```

---

## B. Roles and permissions

### B1. Roles (Decided: 3 roles)

| Role | Purpose |
|---|---|
| **Super Admin** | Full control, including admins and settings. **At least 2** (Proposed), so there is always a second approver. |
| **Sub Admin** | Daily operations: users, organisations, content, reports, verification, support. |
| **Auditor** | Read-only oversight: audit log, reports, history. Sees personal data masked. |

### B2. Sub Admin areas (Proposed)

There is one Sub Admin role. A Super Admin switches areas on or off for each Sub Admin: **Users, Organisations, Content, Reports, Verification, Support**. Inside the code every check is a single permission (for example `users.suspend`), so custom roles can be added later without a redesign.

### B3. Permission matrix (Proposed)

| Permission | Super Admin | Sub Admin | Auditor |
|---|---|---|---|
| `dashboard.read` | ✅ | ✅ | ✅ counts only |
| `users.read` (masked) | ✅ | ✅ | ✅ |
| `users.read_sensitive` (email, phone, DOB) | ✅ reason | ✅ reason | ❌ |
| `users.suspend` / `users.restore` / `users.restrict` | ✅ | ✅ reason | ❌ |
| `users.delete` (permanent) | ✅ + 2nd Super Admin | ❌ | ❌ |
| `orgs.read` | ✅ | ✅ | ✅ |
| `orgs.verify` / `orgs.reject` / `orgs.suspend` | ✅ | ✅ reason | ❌ |
| `posts.read` / `comments.read` | ✅ | ✅ | ✅ |
| `posts.remove` / `posts.restore` (and comments) | ✅ | ✅ reason | ❌ |
| `reports.read` | ✅ | ✅ | ✅ |
| `reports.assign` / `reports.resolve` | ✅ | ✅ | ❌ |
| `bulk.execute` (over 50 items) | ✅ + 2nd Super Admin | ❌ | ❌ |
| `data.export` (personal data) | ✅ + 2nd Super Admin | ❌ | ❌ |
| `settings.read` | ✅ | ✅ | ✅ |
| `settings.update` / `maintenance.toggle` | ✅ fresh MFA | ❌ | ❌ |
| `admins.manage` (invite, remove, change areas) | ✅ + 2nd Super Admin | ❌ | ❌ |
| `audit.read` | ✅ all | own actions only | ✅ all |
| `sessions.revoke` (users' or admins') | ✅ fresh MFA | ❌ | ❌ |

### B4. Enforcement (Proposed)

- Every admin API route declares the permission it needs. A guard checks it against the admin's **current** roles and areas, read from the database or a short cache cleared on change. It is never read from token claims alone.
- The UI hides buttons the admin can't use. That is convenience, not protection.
- Nobody approves their own request. Auditor can't be combined with Super Admin or Sub Admin.
- Tests for each route:
  - each role is checked against each permission (vertical escalation);
  - a Sub Admin can't act outside their areas or read another admin's sessions or drafts (horizontal escalation).

### B5. Sensitive-action levels (Proposed)

| Level | Actions |
|---|---|
| Confirm only | View lists, assign a report, add a note |
| Reason required | Suspend, restore, restrict, remove content, view full personal details, reject verification |
| Fresh MFA (5 minutes) | Settings, maintenance mode, revoking sessions, and everything in the row below |
| Second Super Admin approves | Permanent deletion, bulk actions, personal-data export, admin and role changes, security-policy changes |
| Break-glass | Emergency only. Alerts every Super Admin; written review within 48 hours |

Approval flow:

```mermaid
flowchart LR
  R[Request with reason] --> V[Checks: permission, target state]
  V --> AP{Second Super Admin}
  AP -->|approves within 24 h| E[System runs it via owning service]
  AP -->|rejects or expires| X[Closed]
  E --> AU[Audit row]
  X --> AU
```

### B6. Admin lifecycle (Proposed)

- A Super Admin invites; a second Super Admin approves; the new admin sets up MFA on first sign-in.
- An admin idle for 30 days is suspended automatically.
- Every 90 days a Super Admin confirms each admin still needs access. This is recorded.
- Drop the unused `users.account_type = 'platform_admin'` value. Admins exist only in `platform_admins`.

---

## C. Modules (Proposed)

### C1. First release

| # | Module | Scope |
|---|---|---|
| 1 | Foundation | Admin sign-in, MFA, sessions, 3 roles with Sub Admin areas, audit log, invite flow |
| 2 | Dashboard | Total users, signups (day, week, month), active users, organisation and institution counts, pending reports and verifications, recent admin activity. Counts come from cached totals, never `count(*)` on each page load. |
| 3 | Users | Search and filter, masked profile view, account state, suspend, restore, temporary restriction, account history from the audit log |
| 4 | Organisations and institutions | Review queue and decisions (backend exists), profile view, suspension history |
| 5 | Content | Posts and comments: view, remove, restore. The owner sees the reason. |
| 6 | Reports | A "Report" button for users on posts, comments, profiles and pages, then a moderation queue, assignment, an action, a note to the reporter, and one appeal per decision |

### C2. Second release

- Support and grievance tickets, with IT Rules timers.
- Media: scan status, quarantine, failed processing.
- Notifications: failed emails, retry.
- Platform settings and feature flags, upload limits, maintenance mode.
- System health page linking to Grafana. It does not duplicate monitoring.
- Two-person approvals for more actions; access reviews.

### C3. Later

- Messaging oversight. Messaging isn't built yet.
- Jobs and recruiter verification.
- Spam detection.
- Compliance reports.

### C4. Architecture shape

- **Admin UI:** a separate Next.js app (`frontend/admin`), never part of the public site.
- **Admin API:** stays in `admin-service` under `/api/admin/*`. The existing `/api/platform/*` moves there.
- **Data ownership:** the admin API changes data only by calling the owning service's function. For example, suspending a user calls identity's function, so the business rules stay in one place. It never writes other services' tables directly.
- **Admin-only tables** (admins, roles, sessions, audit, approvals, reports, tickets) live in their own `admin` schema. Platform data is not copied.
- **Lists:** keyset pagination, a cap of 100 rows, server-side filters, an index for every new query.
- **Bulk reads:** admin list endpoints have per-admin rate limits; exports go through the approval flow.

---

## D. Staging and production infrastructure (Proposed)

### D1. Staging (existing Hostinger server, no new server)

| Item | Plan |
|---|---|
| New containers | `admin-web` (about 200 MB). The admin API runs inside `core` for now. |
| Host | `admin.<staging-domain>`. Caddy and APISIX accept it **only from the WireGuard network**. |
| VPN | WireGuard on the host (UDP 51820), one key per admin |
| Identity | Separate staging admin accounts; a separate admin signing key |
| Data | Fake data only. Never a copy of production. |
| Secrets | Separate from production; nothing shared |
| Email | Test mailbox or sandbox sender only |
| Extra cost | ₹0. About 300 MB of extra memory. |

Options compared:

| Option | Cost | Isolation | Verdict |
|---|---|---|---|
| A. Existing staging server, separate containers and network | ₹0 | Good enough for fake data | **Recommended** |
| B. Separate staging server | About ₹1,000+/month | Better | Not needed for staging |
| C. Kubernetes (k3s) | ₹0, but more work | Good | Too much to run for a small team now |

### D2. Production (when it is built)

- Admin UI and API run on the production app server, on **their own Docker network**, published only on the WireGuard interface. They never sit behind the public site.
- The admin API connects to the database with its **own DB role**. On the audit table it can insert but not update or delete.
- No dedicated admin server for now (fewer than 20 admins). Revisit at 50+ admins or if a security review asks for it.
- Staging and production share **no keys, passwords, database or storage**.
- Backups: the admin schema is included in nightly backups to R2, and restores are rehearsed.

### D3. Tools and licences

Licences are from current knowledge. **Each will be verified against the official project site before the final document.**

| Need | Tool | Licence | Free edition enough? | Notes |
|---|---|---|---|---|
| Private access | WireGuard | GPL-2.0 | Yes | Built into Linux. Nothing to share back unless we change it. |
| Admin identity and MFA | Our backend, using `otplib` (TOTP) and `@simplewebauthn` (passkeys) | MIT | Yes | Keycloak (Apache-2.0) only if single sign-on is needed later |
| Permissions | Code in the admin API | — | — | OPA (Apache-2.0) not needed for 3 roles |
| Container runtime | Docker Engine + Compose | Apache-2.0 | Yes | Already in use |
| Database | PostgreSQL 16 | PostgreSQL | Yes | Already in use |
| Cache | Redis (kept, 22 Nov decision) | Redis 8: AGPL-3.0 / SSPL / RSAL | Yes for self-hosting | Valkey (BSD-3) is the fallback |
| Metrics | Prometheus | Apache-2.0 | Yes | Services already expose `/metrics` |
| Dashboards | Grafana OSS | AGPL-3.0 | Yes | AGPL matters only if we change and offer its code |
| Logs | Loki | AGPL-3.0 | Yes | Same note as Grafana |
| Tracing | OpenTelemetry + Tempo | Apache-2.0 / AGPL-3.0 | Yes | Second release |
| Uptime | Uptime Kuma | MIT | Yes | About 100 MB |
| Image scanning | Trivy (in CI) | Apache-2.0 | Yes | |
| Malware | ClamAV (running) | GPL-2.0 | Yes | |
| Backups | restic → Cloudflare R2 | BSD-2 | Yes | R2's free tier covers 10 GB |
| CI/CD | GitHub Actions, self-hosted runner | — | Yes | Already in use |

---

## E. Privacy, audit and retention (Proposed)

### E1. Personal data in the admin panel

- **Masked by default:** email `a***@gmail.com`, phone `******4321`, date of birth shown as age only.
- **Full value:** needs `users.read_sensitive` and a reason. The view itself is audited.
- **Under 18:** a badge is shown to admins. No export of a child's account without a second Super Admin.
- **Exports:** Super Admin only, second approval, download link valid 24 hours, file watermarked with the admin's id, export recorded.
- **Messaging (later):** admins never browse conversations. They see only **reported** messages plus a few around them, with a reason, and each access is audited.

### E2. Admin audit log

- A separate table in the `admin` schema, **append-only**:
  - the admin API's DB role can insert but not update or delete;
  - each row carries a hash of the previous row, so an edit or a gap is detectable;
  - a daily copy goes to R2 with object lock.
- **Fields:** admin id, role, permission used, action, target type and id, reason or ticket, old and new values, approval id, request (correlation) id, environment, IP, browser, time, result.
- **Logged:** every change, every sensitive read, every sign-in (success and failure), every permission change.

### E3. Retention

| Data | Kept for | Basis |
|---|---|---|
| Admin audit log | 3 years | Accountability (Proposed) |
| Security and sign-in logs | 180 days minimum | CERT-In directions, 2022 |
| Closed reports and tickets | 1 year, then personal details removed | DPDP data minimisation |
| Removed content | 90 days (appeals, legal requests), then deleted | IT Rules 2021 |
| Admin sessions | 30 days | Proposed |

### E4. Account deletion

- An admin-started deletion uses the **same deletion function** as self-deletion.
- Audit rows keep only the account id, never the name or email.
- Reports and tickets about the person drop their personal details.

### E5. Grievance and rights requests

- Support tickets track **acknowledgement within 24 hours** and **resolution within 15 days** (IT Rules 2021).
- DPDP rights requests (access, correction, erasure) get a **90-day** timer.
- A Grievance Officer is required before 5M users. That person can be a Super Admin or Sub Admin with the Support area.

This is engineering guidance, not legal advice; counsel should confirm it.

---

## Open questions

1. Approve group A (WireGuard, passkey or TOTP, read-only mobile, 15 minutes idle / 8 hours maximum, break-glass)?
2. Confirm one Sub Admin role with areas switchable per person?
3. Confirm at least 2 Super Admins?
4. Confirm the first-release module list (C1)?
5. Confirm audit retention of 3 years?
6. Admin host name for staging and production?

## Next step

After approval:
1. Write `01-admin-requirements-and-current-state.md` and `02-admin-access-security-and-rbac.md`.
2. Wait for approval.
3. Write the architecture and database proposal.
