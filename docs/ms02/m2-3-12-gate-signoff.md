# M2-3-12 — Sprint 3 gate walk & sign-off

**Walked:** 2026-10-10 by Mohamed Sarjun
**Scope:** acceptance-criteria walk for Sprint 3 (core auth + OTP), plus a
doc-vs-code re-check of `docs/ms02/sprint-3.md`.
**Verdict:** **PASS — gate closed 2026-10-11.** Three of the six gaps logged
on 2026-10-10 are fixed (section 10); the other three are scheduled in
Sprint 4 with an owner and a date. The only item outside the code is the SMS
channel (M2-3-08), which stays Deferred until TRAI DLT registration.

## 1. Automated gates (run at walk time, commit `b1f0ddf8`)

| Gate | Result |
| --- | --- |
| `tsc --noEmit` (identity-access) | OK, 0 errors |
| `oxlint src/ test/ --deny-warnings` | 0 warnings, 0 errors |
| `npm run test:cov` | **243/243** (17 suites) |
| Auth/OTP coverage gate (≥ 90 %) | **PASSED** — statements 99.47 %, branches 97.4 %, functions 100 %, lines 100 % |
| `npm run test:e2e` | 1/1 |
| `tsc --noEmit` (apps/web) | OK, 0 errors |
| `next lint` (apps/web) | 0 warnings, 0 errors |
| `npm test` (apps/web) | **41/41** (6 suites) |
| GitHub Actions (PR #8, `e82092f3`) | Backend + Frontend CI **green** — run [38036855218](https://github.com/Indian-Innovators-Hub/IIHub_Project/actions/runs/38036855218) |
| CI red proof (M2-3-07, PR #7) | Backend CI **failed** at Run Test Suites as designed — run [38036383316](https://github.com/Indian-Innovators-Hub/IIHub_Project/actions/runs/38036383316) |

## 2. Live backend walk (14/14 — `docs/evidence/m2-3-12/gate-walk-20261010.json`)

| # | Check | Result |
| --- | --- | --- |
| 1 | `GET /health` | 200, pg/redis/mongo up |
| 2 | `POST /register` (student) | 201 `{verification:'sent'}` + real CPaaS 201/EM_104 |
| 3 | OTP code issued in Redis | present |
| 4 | Wrong OTP | 401 `attemptsRemaining: 4` |
| 5 | Correct OTP | 201, `accountState: 'active'` |
| 6 | `POST /login` | 200 + `Set-Cookie iihub_at` (HttpOnly, SameSite=Lax) and `iihub_rt` (`Path=/api/auth`, HttpOnly) |
| 7 | Login JSON body | still returns the token pair (Bearer/Postman clients) |
| 8 | `GET /me` with **cookie only** (no Authorization header) | 200 profile — guard reads the cookie |
| 9 | `POST /refresh` with **cookie only** | 200 rotated pair + fresh cookies |
| 10 | `POST /logout` | 200, both cookies cleared (`Max-Age=0`) |
| 11 | Reuse revoked cookie | 401 `Session Expired - Please Login Again` |
| 12 | Duplicate register | 409 |
| 13 | `college_admin` login while `pending_approval` | 401 refused (TC_AUTH_004) |
| 14 | Rate-limit/policy values re-checked against code | match §6 of sprint-3.md (5/60 login, 5/15 failed, 3/60 OTP, 5/60m register, 60 s resend) |

## 3. Frontend walk (M2-3-10 evidence, same day)

Manual E2E **15/15** — signup → OTP → verify → `/login?verified=1`, verified +
pending-approval notices, pending login refused, HttpOnly cookies, responsive
shots at 375/768/1920 (`docs/evidence/m2-3-10/`). Mobile nav = sticky header +
scrollable section chips; the missing hamburger is logged as gap 5.

## 4. Doc-vs-code re-check of `docs/ms02/sprint-3.md` (fixes applied today)

| Doc claim | Reality | Fix |
| --- | --- | --- |
| `/otp/resend` returns 200 | default Nest code is **201** | doc updated |
| CPaaS endpoint `/v1.1/emails` | `/v1.1/email/template` (or `/v1.1/email`) | doc updated |
| `phone` in E.164 `+91…` | 10-digit `^[6-9]\d{9}$`, no country code | doc updated |
| `auth_provider: email \| google` | CHECK widened + `github` (migration `20261010170000`) | doc updated |
| `account_type: individual (platform_admin reserved)` | CHECK widened + `org_member` | doc updated |
| `account_state` without `rejected` | CHECK widened + `rejected` | doc updated |
| Endpoints, rate limits, session numbers (30 m/7 d/3), OTP policy, env vars, cookie names | match code | verified, no change |

## 5. Database

- Migration `20261010170000_widen_sprint4_enum_checks` applied to **dev** and
  `iihub_test`; `pg_constraint` verified: `account_role` (7 values),
  `account_state` (+`rejected`), `account_type` (+`org_member`),
  `auth_provider` (+`github`), `users_phone_key` UNIQUE.
- Schema workbook `IIHub_Database_Schema.xlsx`: new **"Changes - S3"** sheet
  records the 15 → 17 column amendment (`first_name`/`last_name`) and the rest
  of the Sprint 3 DDL; sprint sheet M2-3-01 amended to 17 columns.

## 6. CPaaS email (M2-3-05)

Real send with the `first_name` merge variable: register → API 201 and Zoho
**201 `EM_104` "Email request received"** to `keralajewellersadmin@gmail.com`
(request id `…cfdc5e80…`). **Human follow-up:** open the CPaaS console template
tied to `CPASS_EMAIL_TEMPLATE_KEY`, paste
`services/identity-access/src/otp/templates/otp-email.html` and define the
`first_name` merge field (alongside `code`, `expiry_minutes`), then eyeball
the delivered email.

## 7. Known gaps (logged, each with an owner)

| # | Gap | Reference | Owner |
| --- | --- | --- | --- |
| 1 | No CSRF token protection for cookie-authenticated state-changing requests | AC-07.5 | Aravinth G |
| 2 | T&C consent validated but never stored (no consent timestamp/version on the user row) | TC_AUTH_001 | Aravinth G |
| 3 | Failed logins are not audited (`logAction` fires only on register/logout) | TC_AUTH_006 | Mohamed Sarjun |
| 4 | `audit_log` has no "Result" (success/failure) column | Master doc §9.4.1 | Mohamed Sarjun |
| 5 | No mobile hamburger menu (sticky header + chip nav today) | TC_SEC_004 | Aakash |
| 6 | Post-OTP redirect is `/login?verified=1`; AC-01.2 still describes profile-setup/home | AC-01.2 | Aakash + PM (reconcile the AC) |

## 8. Not walked here (external / deferred)

- **SMS OTP** (M2-3-08/13): sender/template blocked on TRAI DLT + CPaaS
  approval — PM, escalate 2026-10-17.
- **Google/GitHub OAuth**: stubs (`/callback`), by design this sprint.

## 9. Sign-off

| Role | Name | Date | Signature |
| --- | --- | --- | --- |
| Walked by | Mohamed Sarjun | 2026-10-10 | signed (this note) |
| Gate closed by | Mohamed Sarjun | 2026-10-11 | signed (section 10) |
| Frontend | Aakash |  |  |
| Backend | Aravinth G |  |  |
| PM |  |  |  |

Changes delivered through **PR #8** (`feature/S3-frontend` → `milestone-2`,
one approval required per the master document).

## 10. Gate closure — 2026-10-11

**Re-verified after the follow-up fixes** (commit `e63b0157`, on `milestone-2`):
`tsc` and `oxlint` clean; backend **248/248** (17 suites); auth+otp coverage
99.48 % statements / 97.50 % branches / 100 % functions / 100 % lines (gate 90 %);
web 41/41; dev database untouched (4 users, 0 audit rows). Migration
`20261011120000_add_consent_and_audit_result` verified down → up on `iihub_test`.

| Gap (section 7) | Outcome |
| --- | --- |
| 2 T&C consent not stored | **Fixed** — `users.consent_at` (users = 18 columns) |
| 3 Failed logins not audited | **Fixed** — `login_failed` audit row, `result = failure` |
| 4 `audit_log` has no Result | **Fixed** — `audit_log.result` (`success` / `failure`, CHECK) |
| New: login email was case-sensitive | **Fixed** — `LoginDto` lower-cases and trims the email |
| 1 No CSRF token | Open — **M2-4-11**, Aravinth G, 2026-10-14 → 2026-10-15 |
| 5 No mobile hamburger menu | Open — **M2-4-12**, Aakash, 2026-10-13 → 2026-10-14 |
| 6 Post-OTP redirect vs AC-01.2 | Open — **M2-4-12**, Aakash + PM, 2026-10-13 → 2026-10-14 |

**Other items**

- **M2-3-13** (PM: CPaaS sender approval + production keys) reported **done** by
  Mohamed Sarjun on 2026-10-11. The SMS channel itself (**M2-3-08**) stays
  **Deferred**: its sender and template cannot be registered until TRAI DLT
  registration is complete.
- Also moved to Sprint 4 (proposed, M2-4-08 to M2-4-10): OAuth sign-up rules
  (default role, consent, provider linking), the recognition-dataset table, and
  audit search indexes + `institutions` CHECKs.

**Blockers:** none open for Sprint 3. Every remaining item above has an owner
and a target date.

**Countersigns** — recorded as pending, not assumed: Aakash, Aravinth G and the
PM have not signed the table in section 9 yet.
