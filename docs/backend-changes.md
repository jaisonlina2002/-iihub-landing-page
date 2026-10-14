# Backend changes the new auth UI needs

The redesigned `/signup` and `/login` screens are **frontend only**. Nothing
in `services/` was touched. This file lists what the backend must grow for
the new screens to work fully, so the two tracks can be scheduled
independently.

Status legend: ✅ already works · ⏳ planned · ❌ will not work until done

---

## 1. Sign-in by username — ❌ blocked on backend

**Frontend (done):** `/login` now has one field labelled
**"Email or Username"**, validated by `validateIdentifier()` in
`apps/web/src/lib/validation/auth.ts`.

**Backend today:** `POST /api/auth/login` takes `{ email, password }` and
looks the user up by email only.

**What happens now:** typing an email works normally. Typing a username
passes client validation, is sent in the `email` slot
(`LoginForm.tsx`), and the server answers **401**, which the UI shows as
*"Email or password is incorrect."* — confusing, but not a crash.

**Required change:**

| File | Change |
|---|---|
| `services/identity-access/src/auth/dto/login.dto.ts` | Accept an optional `username` field, or rename `email` to `identifier` |
| `services/identity-access/src/auth/auth.service.ts` | Resolve the account with `WHERE email = $1 OR username = $1` |
| `services/identity-access/prisma/schema.prisma` | Add a `username String? @unique` column if one does not exist |

**Username rules the frontend already enforces** — the backend must match
them or a valid client value will be rejected:

```
3-32 characters
letters, digits, dot (.), dash (-), underscore (_)
```

**Effort:** small — one query change plus a DTO field. No token, session or
cookie change.

---

## 2. Google sign-in — ⏳ M2-4-07

**Frontend (done):** `GoogleSignupButton.tsx` renders on `/login` and on
step 1 of `/signup`. It is an explicit **placeholder** — clicking it shows a
dismissible *"Coming soon in Sprint 6"* notice and does **not** navigate
anywhere. It never pretends to authenticate.

**Required change:**

| File | Change |
|---|---|
| `services/identity-access/src/auth/` | New `GET /api/auth/google` (redirect to Google) and `GET /api/auth/callback` (exchange code, mint session) |
| env | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` |
| `.env.example` | Document all three |

`GET /api/auth/callback` is already mapped in the Nest router, so the route
slot exists — only the handler is empty.

**Frontend switch-over:** replace the body of `handleClick()` in
`GoogleSignupButton.tsx` with a redirect to the server's authorisation
endpoint. Nothing else in the component changes.

---

## 3. Attempts remaining on OTP verify — ⏳

**Frontend (done):** `OtpView.tsx` accepts an optional `attemptsLeft` prop
and renders it only when supplied.

**Backend today:** `POST /api/auth/otp/verify` returns `{ message }` only.

**Required change:** include `attemptsRemaining: number` in the verify
response so the UI can show a real counter instead of nothing.

---

## 4. M2-4-09 — three endpoints the new screens call ❌

All three are called by `lib/api/auth.ts` today and will **404** until the
server implements them. The frontend is complete and needs no change when
they land.

### 4a. `POST /api/auth/forgot-password`

```jsonc
// request
{ "identifier": "user@example.com" }   // email OR username

// response — MUST be byte-identical for a known and an unknown identifier
{ "message": "accepted" }
```

**Security requirement:** the server must answer identically whether or not
the account exists — same status, same body, same timing class. Any
difference is an enumeration oracle. The frontend already collapses every
HTTP status to one sentence (`sanitizeRecoveryError`), but that only hides
the problem in the UI; the response itself must not leak it.

### 4b. `POST /api/auth/reset-password`

```jsonc
// request
{ "identifier": "user@example.com", "otp": "123456", "password": "..." }

// response
{ "message": "password updated" }
```

Must consume the recovery code in the same transaction that sets the
password, so a code cannot be spent twice.

| Status | Frontend shows |
|---|---|
| `410` | "That code has expired. Please request a new one." |
| `400` / `422` | "That code is not correct. Please check it and try again." |
| `429` | "Too many attempts. Please wait a moment before trying again." |
| `423` | lockout message |

The password is validated client-side against **the same** `validatePassword`
used at sign-up, so the server should apply the identical rule rather than a
stricter one — otherwise a password accepted at registration becomes
impossible to reset to.

### 4c. `POST /api/auth/google/confirm`

```jsonc
// request — only what the user ADDED on the confirm screen
{ "mobile": "9876543210", "acceptTerms": true }

// response
{ "message": "account created" }
```

Requires the pending-OAuth session cookie that `GET /api/auth/callback` set.
**Name and email are deliberately not sent** — they were proven by Google and
the server already holds them; accepting them from the client would let the
account be created against a different identity than the one that
authenticated.

Success must clear the pending session and mint the normal session cookies,
because the browser goes straight to `/profile-setup` afterwards with no
further round-trip.

---

## 5. Already correct — no work needed

| Endpoint | Status |
|---|---|
| `POST /api/auth/register` | ✅ Frontend payload matches `RegisterDto` exactly (`fullName`, `email`, `mobile`, `password`, `accountRole`, `acceptTerms`). Verified live: returns **201** |
| `POST /api/auth/otp/verify` | ✅ Works |
| `POST /api/auth/otp/resend` | ✅ Works |
| CORS | ✅ `CORS_ORIGINS` already lists `http://localhost:3000` |

---

## Known local-only issue (not blocking)

The Compose `identity-access` service passes `DATABASE_URL` through from the
root `.env`, which reads `localhost:5432`. That resolves correctly **on the
host** but resolves to the container itself **inside** the container, so
`docker compose up` crash-loops that one service with `P1001`. Local
development runs the API on the host instead, which is what the `.env` is
written for. Staging must either rewrite the host to `postgres` or set a
container-specific `DATABASE_URL`.
