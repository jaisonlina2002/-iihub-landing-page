# Sprint 3 — Core Auth & OTP (M2-3)

Living reference for the `identity-access` service (NestJS + Postgres + Redis).
Task-level status lives in the Sprint 3 sheet (`sprint-3-core-auth-and-otp.xlsx`);
this file is the "how it works / how to run it" companion required by M2-3-04.

## 1. Auth flow

```
register ──► users row (pending_verification) ──► OTP email (CPaaS)
                                                        │
                                       verify code ◄────┘
                                            │
              ┌─────────────────────────────┴──────────────────────────┐
              ▼                                                        ▼
   individual personas                                        college_admin / corporate_admin
   → account_state = active                                   → account_state = pending_approval
              │                                                        │
              ▼                                                        ▼
   login OK                                                login REFUSED (401) until an admin
              │                                            approves → active   (TC_AUTH_004)
              ▼
   access + refresh tokens (JSON body + httpOnly cookies)
              │
   refresh rotates pair → logout revokes session + clears cookies
```

- Only `active` accounts can log in (`validateCredentials` returns null for
  every other state — `pending_approval` accounts are blocked, not restricted).
- Register/login/verify/resend/refresh/logout all write or depend on Redis:
  OTP codes, attempt counters, rate-limit buckets and sessions live there.

## 2. Endpoints (base path `/api/auth`)

| Method | Path             | Body                                        | Success (status) | Notable errors |
| ------ | ---------------- | ------------------------------------------- | ---------------- | -------------- |
| POST   | `/register`      | `fullName, email, mobile(10d), password, accountRole, acceptTerms` | 201 `{message, verification: 'sent'\|'failed'}` | 400 validation, 409 duplicate email, 429 rate limit |
| POST   | `/otp/verify`    | `identifier, otp`                           | 201 `{message, accountState}` | 401 invalid code (+`attemptsRemaining`), 410 expired, 429 lockout |
| POST   | `/otp/resend`    | `identifier`                                | 201 `{message}`   | 429 cooldown/lockout with `Retry-After` |
| POST   | `/login`         | `email, password`                           | 200 `{accessToken, refreshToken, tokenType, expiresIn, user}` + `Set-Cookie` | 401 generic, 429 failed-attempt lock |
| POST   | `/refresh`       | `refreshToken?` (Bearer clients)            | 200 new pair + rotated cookies | 401 when neither body nor cookie carries a valid refresh token |
| POST   | `/logout`        | –                                           | 200 `{message: 'Logged out'}` + cleared cookies | 401 |
| GET    | `/me`            | `Authorization: Bearer` or cookie           | 200 profile      | 401 `Session Expired - Please Login Again` |
| GET    | `/callback`      | –                                           | OAuth stub (not implemented) | – |

All 401s from authenticated routes return the single text
`Session Expired - Please Login Again`, so a caller cannot distinguish a
missing, forged, expired, idle, evicted or logged-out token.

## 3. Account states, roles, names

- `account_state` (CHECK enforced): `pending_verification` → `active` or
  `pending_approval` on successful email verification; `suspended` /
  `deactivated` reserved for admin actions; `rejected` available for the
  approval flow (added 2026-10-10); login allowed only for `active`.
- `account_role` (CHECK enforced, = `ACCOUNT_ROLES` in
  `registration.constants.ts`): `student, researcher, employee, mentor,
  freelancer, college_admin, corporate_admin`. The two `*_admin` roles go to
  `pending_approval` (TC_AUTH_004).
- `auth_provider` (CHECK): `email | google | github` (`github` added for
  Sprint 4 OAuth; Google/GitHub flows are stubs).
- `account_type` (CHECK): `individual | org_member | platform_admin`
  (`org_member` + `platform_admin` reserved for the approval flow and the
  admin permission tier — grant flow lands in Sprint 4).
- Names: sign-up collects one **Full name**. The row stores `full_name`
  (as typed) plus `first_name` (NOT NULL) / `last_name` split on the first
  space (migration `20261009120000`, backfilled). The OTP email greets with
  **first name only** ("Hi Aakash,"), neutral "Hi there," for unknown emails.
- `phone`: 10-digit Indian mobile `^[6-9]\d{9}$` (digits only, no country
  code), UNIQUE — one account per mobile.
- `consent_at` (timestamptz, added 2026-10-11): when the user accepted the
  Terms & Conditions. Set at registration (the T&C box must be ticked to get
  that far); existing rows were backfilled with `created_at`. Nullable on
  purpose until the OAuth sign-up path defines its own consent step (Sprint 4).
- Login is case-insensitive on the email: `LoginDto` lower-cases and trims it
  like every other email field (fixed 2026-10-11 — before, `Asha@Gmail.com`
  could not log in to the stored `asha@gmail.com`).

## 4. OTP settings

| Setting | Value | Source |
| --- | --- | --- |
| Code length | 6 digits | `OTP_POLICY.CODE_LENGTH` |
| Expiry | 10 minutes | `OTP_POLICY.EXPIRY_SECONDS` |
| Resend cooldown | 60 s (429 + `Retry-After`) | `OTP_POLICY.RESEND_COOLDOWN_SECONDS` |
| Wrong attempts | 5 → lockout | `OTP_POLICY.MAX_WRONG_ATTEMPTS` |
| Redis keys | `otp:code:`, `otp:attempts:`, `otp:cooldown:` | `OTP_REDIS_PREFIX` |

- **Email**: always on, CPaaS (Zoho) — `POST {CPASS_API_URL}/v1.1/email/template`
  when `CPASS_EMAIL_TEMPLATE_KEY` is set, else `POST {CPASS_API_URL}/v1.1/email`
  with an inline HTML body. Template mode sends merge variables
  `code`, `expiry_minutes`, `first_name`. The HTML template source is
  `services/identity-access/src/otp/templates/otp-email.html` — keep it in
  sync with whatever is pasted into the CPaaS console template.
- **SMS**: only when `CPASS_SMS_ENABLED=true` — currently blocked on M2-3-13
  (TRAI/DLT sender-template approval, M2-3-08).
- Delivery failure never fails registration: the row stays and the response
  says `verification: 'failed'` (use Resend).

## 5. Sessions, cookies, tokens

- Redis session store: one hash per user, `session:{userId}`; a 4th login
  evicts the oldest.
  - idle timeout **30 min**, absolute lifetime **7 days**, max **3 sessions**.
- Access token TTL comes from `JWT_EXPIRES_IN`.
- Browser flow (M2-3-11): login/refresh mirror the tokens into cookies —
  `iihub_at` (access, `Path=/`, Max-Age = access TTL) and `iihub_rt`
  (refresh, `Path=/api/auth`, Max-Age = 7 days); both **HttpOnly,
  SameSite=Lax**, `Secure` only when `NODE_ENV=production`.
  Logout clears both. Bearer-header clients are unaffected: the guard accepts
  either credential, and `refresh` reads the body before the cookie.

## 6. Rate limits (Redis, per key)

| Action | Limit | Key |
| --- | --- | --- |
| Login | 5 / 60 s | `RATE_LIMITS.LOGIN` |
| Failed login lock | 5 / 15 min | `RATE_LIMITS.FAILED_LOGIN` |
| OTP verify | 3 / 60 s | `RATE_LIMITS.OTP` |
| Registration | 5 / 60 min (per IP) | `RATE_LIMITS.REGISTRATION` |
| OTP resend | 60 s cooldown + 5-attempt lock | `OTP_POLICY` |

## 7. Environment variables

Loaded by Nest `ConfigModule` from `services/identity-access/.env` then the
repo-root `.env`. Names only — values never belong in git.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres (services/.env holds the local override) |
| `REDIS_HOST`, `REDIS_PASSWORD` | Redis (host defaults to localhost) |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Access-token signing/TTL |
| `CORS_ORIGINS` | Comma-separated allow-list (empty → allow all) |
| `CPASS_API_URL`, `CPASS_CLIENT_ID`, `CPASS_CLIENT_SECRET` | CPaaS credentials |
| `CPASS_EMAIL_TEMPLATE_KEY` | Template-mode email (merge vars above) |
| `CPASS_FROM_ADDRESS`, `CPASS_SMS_ENABLED` | Sender + SMS gate (false until M2-3-13) |
| `OBSERVE_APP_KEY`, `OBSERVE_APP_SECRET`, `OBSERVE_SERVICE_ID` | Optional Observe APM; both keys present → module registered, otherwise skipped entirely |
| `TEST_DATABASE_URL` | Optional override for the test database |

## 8. Running locally + gates

```powershell
cd services/identity-access
npm install                       # postinstall runs prisma generate
npm run migrate:deploy            # applies prisma/migrations to DATABASE_URL
npm run seed                      # dev-only seed user (seed.sql)
npm run start:dev                 # API on http://localhost:4000
```

Gates (all must pass before commit — README "Gates before any commit"):

```powershell
npx tsc --noEmit -p tsconfig.json
npx oxlint --quiet src/ test/
npm run test:cov                  # unit + DB suites (see below)
npm run test:e2e
```

Coverage gate: `src/auth` + `src/otp` ≥ 90 % on statements/branches/functions/
lines (enforced in CI and by the local gate script).

## 9. Database notes

- Migrations are hand-written SQL under `prisma/migrations/` (with `down.sql`)
  and applied with `npm run migrate:deploy` (`push: false` — never auto-push).
  Sprint 3 added:
  - `20261009120000_add_user_first_last_name` — derived name columns.
  - `20261009120100_sprint3_integrity_constraints` — `UNIQUE(phone)`,
    `timestamptz` on `users`/`institutions`, four CHECK constraints, drop the
    dead `sessions` table (sessions live in Redis).
    Run the test-data cleanup first if migrating a database that still has
    duplicate fixture phones.
  - `20261010170000_widen_sprint4_enum_checks` — widens the CHECKs for
    Sprint 4: `account_type` + `org_member`, `auth_provider` + `github`,
    `account_state` + `rejected`.
  - `20261011120000_add_consent_and_audit_result` — `users.consent_at`
    (backfilled) and `audit_log.result` (`success | failure`, CHECK, default
    `success`).
- **Tests never touch the dev database.** `test/support/test-db-env.ts`
  (jest `setupFiles`, unit + e2e) redirects `DATABASE_URL` to `iihub_test`
  locally; `TEST_DATABASE_URL` overrides; CI keeps the workflow's throwaway
  `iihub_aems_test`. Create/migrate it once:

  ```powershell
  # CREATE DATABASE iihub_test; then:
  $env:DATABASE_URL = '<same URL>/iihub_test'; npm run migrate:deploy
  ```

- `audit_log` is append-only (DB trigger + RESTRICT FK). Tests may `TRUNCATE`
  it only inside `iihub_test`; cleanup of polluted dev databases = TRUNCATE
  audit rows for `*@iihub.test` actors, then delete those users.

## 9a. Which database holds what (as built, 2026-10-11)

Master doc §7.2 assigns each kind of data to a store. This is how Sprint 3
actually uses them:

| Store | Holds today | Matches Master doc? | Notes |
|---|---|---|---|
| **PostgreSQL** | `users`, `institutions`, `audit_log` | Yes | The audit trail is here by decision (Master doc §7.3.16.8), not in MongoDB as the reference schema workbook shows. The unused `sessions` table was dropped. |
| **Redis** | Sessions (`session:{userId}` hash, 30 min idle / 7 d / 3 sessions), OTP codes, attempts and cooldowns (`otp:*`), rate-limit counters (`rate:*`) | Yes, with different TTLs | Master doc §7.2.4 shows session 24 h and OTP 5 m; the sprint spec (30 m / 7 d, OTP 10 m) is what is built. |
| **MongoDB** | Nothing. The container runs and `/health` pings it over a TCP socket; the service has no MongoDB driver and writes no documents. | Not used yet | Reserved for system logs (90-day TTL), messages and post analytics (Phase 2 — messaging, MS-12). |

Two follow-ups, both small:

- **System logs** (Master doc §7.2.3) currently go to the Nest console logger,
  not to MongoDB.
- **`/health` treats MongoDB as required** (`allUp` includes it), so the API
  would report unhealthy if only MongoDB were down even though nothing uses it.
  Decide whether to make that check informational until MongoDB has a real user.

## 10. Open items / decisions

- **Username/handle field**: not in the schema (login is email-only). Raise
  with the team whether Sprint 4 adds one.
- **`account_type` CHECK** — widened 2026-10-10 to
  `individual | org_member | platform_admin` (migration
  `20261010170000`); the grant flow itself is a Sprint 4 task.
- **SMS OTP**: blocked on M2-3-13; email is the only delivery channel.
- **CPaaS console**: paste `otp-email.html` into the template tied to
  `CPASS_EMAIL_TEMPLATE_KEY` whenever the greeting/copy changes; required
  merge variables are `code`, `expiry_minutes`, `first_name`.
- **Role enum drift**: the Master doc (`IIHub_Database_Schema.xlsx`) and the
  sprint sheets historically listed `institution / startup / industrialist`
  — the code/DB set above is canonical; Master doc (r12/r14/r15/r16) and both
  sprint sheets synced 2026-10-10; Sprint 3 changes are recorded in the
  workbook's "Changes - S3" sheet (column count amended 15 → 17, then 18 with `consent_at` on 2026-10-11).

## 11. Known gaps (logged at the M2-3-12 gate, 2026-10-10; updated 2026-10-11)

| # | Gap | Reference | Owner | Status |
| --- | --- | --- | --- | --- |
| 1 | No CSRF token protection for state-changing requests authenticated by cookie (`iihub_at`) | AC-07.5 | Aravinth G | Open - planned Sprint 4 |
| 2 | T&C consent is validated at signup but never stored on the user row | TC_AUTH_001 | Aravinth G | **Fixed 2026-10-11** - `users.consent_at` |
| 3 | Failed logins are not audited | TC_AUTH_006 | Mohamed Sarjun | **Fixed 2026-10-11** - `login_failed` audit row (best effort; the client still gets the one generic 401) |
| 4 | `audit_log` has no "Result" (success/failure) column | Master doc §9.4.1 | Mohamed Sarjun | **Fixed 2026-10-11** - `audit_log.result` |
| 5 | No mobile hamburger menu - landing uses a sticky header + scrollable chip nav at <768 px | TC_SEC_004 | Aakash | Open - planned Sprint 4 |
| 6 | Post-OTP redirect goes to `/login?verified=1` (+ pending-approval notice); spec AC-01.2 still describes profile-setup/home | AC-01.2 | Aakash + PM (reconcile the AC) | Open - decision |
| 7 | Login did not lower-case the email, so mixed-case input failed against the stored lower-case address | TC_AUTH_006 | - | **Fixed 2026-10-11** |

Moved to Sprint 4 (see the Sprint 4 sheet): default `account_role` and consent
for OAuth sign-ups, one-vs-many linked providers, the recognition-dataset
table, audit search indexes, and CHECKs on `institutions`.
