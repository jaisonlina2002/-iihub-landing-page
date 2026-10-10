# Sprint 3 — Core Auth & OTP via CPaaS (Summary)

**Milestone:** MS-02 Auth & Accounts · **Sprint window:** 2026-10-03 → 2026-10-10 (gate closed 2026-10-11)
**Branch:** `milestone-2` · **Result:** 12 of 13 tasks Completed, 1 Deferred (M2-3-08, SMS — TRAI DLT)

## 1. Goal

Build the identity core: the users table on the agreed schema, sign-up with
email OTP, login/logout with Redis-backed sessions, the audit trail, and the
sign-up / login / OTP screens.

## 2. What was delivered

- **Users and audit tables** — `users` (18 columns), `institutions`, and an
  append-only `audit_log` (13 columns; a database trigger blocks update and
  delete).
- **Auth API** (`/api/auth`): register, login, logout, refresh, `otp/verify`,
  `otp/resend`, `me`, and an OAuth `callback` stub. Validation is
  whitelist-only with one error format and no stack traces.
- **Sessions:** our own JWT (30 min) plus Redis sessions — 30 min idle, 7 day
  absolute, 3 sessions per user, single-use refresh tokens. Login sets
  HttpOnly `iihub_at` / `iihub_rt` cookies; Bearer headers still work.
- **OTP via Zoho CPaaS:** 6 digits, 10 min expiry, 5 wrong attempts, 60 s
  resend cooldown; email greets the user by first name. The SMS channel is
  coded but off (`CPASS_SMS_ENABLED=false`).
- **Rate limits (Redis):** 5 login/min, 3 OTP/min, 5 registrations per IP per
  hour, 5 failed logins then a 15-minute lockout, with `Retry-After`.
- **Frontend:** `/signup`, `/login`, `/otp` and the landing page, responsive at
  375 / 768 / 1920 px.

## 3. Tasks

| Task | Name | Owner | Completed | Status |
| --- | --- | --- | --- | --- |
| M2-3-01 | Build users table to TARGET schema (IIHub_Database_Schema.xlsx) + auth columns | Sarjun | 2026-10-03 | Completed |
| M2-3-02 | Auth module scaffold, validation and rate limiting | Aravinth | 2026-10-05 | Completed |
| M2-3-03 | Create the append-only audit_log table | Sarjun | 2026-10-05 | Completed |
| M2-3-04 | Sprint 3 documentation | Aakash | 2026-10-10 | Completed |
| M2-3-05 | Register the CPass OTP API and turn on email OTP | Sarjun | 2026-10-08 | Completed |
| M2-3-06 | Set up JWT session handling - 30m idle / 7d refresh / rotation / 3 sessions GATE | Aravinth | 2026-10-08 | Completed |
| M2-3-07 | Contract tests wired into CI | Aakash | 2026-10-08 | Completed |
| M2-3-08 | Enable the SMS OTP channel with CPass | Sarjun | - | Deferred |
| M2-3-09 | Sign-up provisioning - create the user row on registration | Aravinth | 2026-10-08 | Completed |
| M2-3-10 | Build Frontend /signup, /login and OTP entry pages | Aakash | 2026-10-10 | Completed |
| M2-3-11 | Create login and logout API - password check, OTP verify, session | Sarjun | 2026-10-08 | Completed |
| M2-3-12 | Sprint 3 verification | All 3 | 2026-10-11 | Completed |
| M2-3-13 | PM: approve the CPass SMS sender and get production API keys | PM | 2026-10-11 | Completed |

## 4. Quality gates

- Backend: `tsc` and `oxlint` clean; **248/248** tests; auth + OTP coverage
  99.48 % statements / 97.50 % branches / 100 % functions / 100 % lines (gate 90 %).
- Frontend: `tsc` and lint clean; **41/41** tests; manual E2E 15/15.
- Live walk 14/14 (register → OTP → login → cookies → refresh → logout →
  revoked 401 → 409 duplicate → pending admin refused).
- CI: backend and frontend green on the merge; a deliberately broken test
  turned the build red.

## 5. Database changes

Seven migrations: users rebuilt to the target schema (+ `institutions`);
`audit_log`; `first_name` / `last_name`; integrity constraints (unique phone,
`timestamptz`, four CHECKs, unused `sessions` table dropped); widened CHECKs
for Sprint 4 (`org_member`, `github`, `rejected`); `consent_at` and
`audit_log.result`. The audit trail lives in PostgreSQL, sessions in Redis,
and MongoDB is reserved (health-checked only).

## 6. Follow-ups → Sprint 4

OAuth sign-up rules (default role, consent, provider linking) · recognition
dataset table · audit search indexes + `institutions` CHECKs · CSRF token for
cookie requests · mobile hamburger menu and the post-OTP redirect decision.
SMS stays Deferred until TRAI DLT registration. Countersigns for the Sprint 3
gate (Aakash, Aravinth G, PM) are still pending.
