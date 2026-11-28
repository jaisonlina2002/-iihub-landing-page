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
`frontend/shared/validation/auth.ts`.

**Backend today:** `POST /api/auth/login` takes `{ email, password }` and
looks the user up by email only.

**What happens now:** typing an email works normally. Typing a username
passes client validation, is sent in the `email` slot
(`LoginForm.tsx`), and the server answers **401**, which the UI shows as
*"Email or password is incorrect."* — confusing, but not a crash.

**Required change:**

| File | Change |
|---|---|
| `backend/apps/identity-service/auth/dto/login.dto.ts` | Accept an optional `username` field, or rename `email` to `identifier` |
| `backend/apps/identity-service/auth/auth.service.ts` | Resolve the account with `WHERE email = $1 OR username = $1` |
| `database/postgres/baseline/schema.prisma` | Add a `username String? @unique` column if one does not exist |

**Username rules the frontend already enforces** — the backend must match
them or a valid client value will be rejected:

```
3-32 characters
letters, digits, dot (.), dash (-), underscore (_)
```

**Effort:** small — one query change plus a DTO field. No token, session or
cookie change.

---

## 2. Google sign-in — ✅ built (M2-4-07, backend)

The server flow is done and tested (TC_AUTH_007). Individuals only; our own
authorization-code flow with `state` and PKCE; an unverified Google email is
refused; the same verified email as an existing account is **linked** (never a
duplicate); a new person confirms their details first.

| Route | What it does |
|---|---|
| `GET /api/auth/google` | Starts the flow: sets a short-lived state cookie and redirects to Google. Open it with a normal navigation (`window.location`), **not** `fetch`. |
| `GET /api/auth/callback` | The URI registered in Google Cloud. Checks `state`, exchanges the code, then redirects the browser (see below). Never called by the frontend. |
| `GET /api/auth/google/pending` | For the confirm screen: `{ name, email, picture }` held server-side for this browser. `401` when there is no pending sign-in. Send with `credentials: 'include'`. |
| `POST /api/auth/google/confirm` | `{ mobile?, acceptTerms: true }` → `201 { message: "account created" }` and the normal session cookies. |

**Where the callback sends the browser** (`WEB_APP_URL` is the site):

| Outcome | Redirect |
|---|---|
| Known Google account, or linked to an existing account | `/welcome` (already signed in) |
| First-time person | `/google/confirm` and a pending-ticket cookie (read verified profile via `GET /api/auth/google/pending`) |
| Cancelled at Google | `/login?error=google_cancelled` |
| Anything else | `/login?error=google_failed&reason=<reason>` |

`reason` is one of `unverified_email`, `individuals_only`, `account_conflict`,
`account_inactive`, `state_invalid`, `exchange_failed`, `google_error`,
`not_configured`. The login screen already understands the two `error` values;
a clearer message per `reason` is optional.

**Frontend switch-over (M2-4-08 / M2-4-09, not done here):**

1. `GoogleSignupButton.tsx`: replace the body of `handleClick()` with
   `window.location.assign(`${API_BASE_URL}/api/auth/google`)`.
2. `/google/confirm`: stop reading `?name=` / `?email=`; call
   `GET /api/auth/google/pending` on load and show what it returns. On `401`
   go to `/login?error=google_failed`. (The two query parameters are display-only
   and are sent only so the current screen keeps working; the server ignores them.)
3. `POST /api/auth/google/confirm` already matches `confirmGoogleAccount`.

**Settings:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
(`https://<api host>/api/auth/callback`, registered exactly in Google Cloud) and
`WEB_APP_URL`. With the first three empty, the button returns to `/login` with
`reason=not_configured`.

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

## 6. M2-4-12 — organisation track — ❌ blocked on backend

The organisation screens (`/org/signup`, `/org/login`, `/org/landing`) are
implemented and pass validation, rendering and tests, but call three routes
that do not exist yet. Each returns **404** today, which the forms survive —
they show a sanitised message rather than crashing — so the screens can be
reviewed now and will start working the moment these land.

All three live under `/api/auth/org/*` so they never collide with the
individual track, which is individual-only since M2-4-03.

### 6a. `POST /api/auth/org/register`

Called by `registerOrganisation()` in `src/lib/api/org.ts`.

```jsonc
// request
{
  "organisationName":  "Acme Innovations Pvt Ltd",
  "organisationType":  "startup",   // see §6d
  "contactPersonName": "Priya Nair",
  "designation":       "Head of Research",
  "email":             "priya@acmeinnovations.in",
  "mobile":            "9876543210",
  "website":           "https://acmeinnovations.in",  // absolute, or omitted
  "password":          "…",
  "acceptTerms":       true
}
```

| Status | Meaning | What the UI shows |
|---|---|---|
| `201` | Created. Body should carry `verification: 'sent' \| 'failed'`, same as the member register | Routes to `/org/landing?verified=1&name=…` |
| `409` | Email already used by another account | Duplicate-email wording |
| `400` / `422` | Validation failure | "Please check the details you entered." |
| `429` | Throttled | Too-many-attempts wording |
| `500` | Anything else | Generic message |

**Open sign-up (2026-11-26).** Any valid email may register an organisation
or institution, including Gmail and other free mailboxes. A work address
records its domain on the organisation; a free-mail address records none, and
several organisations may share a domain. There is no free-mail error and no
duplicate-domain `409` any more. The only difference a work address makes is
the admin's verified tick (see §9).

### 6b. `POST /api/auth/org/login`

Called by `loginOrganisation()`.

```jsonc
// request — `email` carries an address OR a username
{ "email": "priya@acmeinnovations.in", "password": "…" }
```

| Status | Meaning | What the UI shows |
|---|---|---|
| `200` | Session minted | Routes to `/org/landing` |
| **`403`** | **Wrong portal — the credential belongs to an individual member account** | `WRONG_PORTAL_MESSAGE` + a "Go to member sign in" link to `/login` |
| `423` / `429` | Locked out | Account-locked wording |
| `401` and everything else | Credential failure | One identical sentence (anti-enumeration) |

**The `403` is the important one.** It is a fork in the flow, not an error:
an individual who types their password on the organisation portal must be
sent to `/login`, not told their password is wrong. Only the backend can make
that call — the browser cannot tell from an address. This is the single
contract the wrong-portal guard depends on.

### 6c. `GET /api/auth/org/domain-status` (removed)

Removed with open sign-up: domains are no longer unique, so there is nothing
to warn about.

### 6d. `organisationType` values

The dropdown submits one of eight strings; the labels are display-only:

| Value | Label |
|---|---|
| `startup` | Startup |
| `sme` | Small or medium business |
| `enterprise` | Large enterprise |
| `college` | College or university |
| `research_institute` | Research institute |
| `government` | Government or public sector |
| `ngo` | NGO or non-profit |
| `other` | Other |

If the approval flow wants a different taxonomy, change
`ORGANISATION_TYPES` in `src/lib/validation/org.ts` — it is the single source
for the dropdown, the payload type and the tests.

### 6e. What already works without a backend

- `/org/signup` renders, validates all ten fields, and shows the free-mail
  error **while typing** (`priya@gmail.com` is refused the moment the
  domain is complete, before the other eight fields are filled).
- `/org/login` renders, and the wrong-portal branch is unit-tested against a
  synthetic `403`, so the guidance appears the moment the endpoint exists.
- `/org/landing` renders the "Domain verified" label with no backend at all.

### 6f. Institutes use the same door (M2-5-02) - done

`college` and `research_institute` are accepted by `POST /api/auth/org/register`
and stored as an **institution** (its own table, one active admin in
`institution_members`, `users.account_type = 'institution'`), not as an
organisation. The email-code step approves the institution the same way it
approves an organisation (`org_domain_verified`, `entityType: institution`),
and an approved institute admin signs in on `POST /api/auth/org/login`; that
response carries `user.accountType: "institution"`. The member `/login` answers
an institute admin with the same 403 portal hint it gives organisation admins.
The old "will open soon" refusal is gone.

### 6g. Cookie names changed

The session cookies are now `i2hub_at`, `i2hub_rt`, `i2hub_pa` and the Google
flow cookies `i2hub_g_state`, `i2hub_g_pending` (were `iihub_*`). Anyone signed
in at the moment of the deploy is signed out once. The web client never reads
these by name (they are `HttpOnly`), so no frontend change is needed.

### 6h. Profile picture on profile setup step 1

`PUT /api/profile/setup/step-1` accepts an optional `avatarUrl`: a small
`data:image/png|jpeg|webp;base64,...` string the browser built (it crops to a
square and shrinks to 256px first), or an `https://` link such as the Google
photo stored at Google sign-in. Capped at 60,000 characters so the request
stays under the 100 KB body limit. `""` or `null` removes the picture; leaving
the field out keeps it. `GET /api/profile/setup` and every save response now
return `avatarUrl`. It is stored in `users.avatar_url` (text), so there is no
migration. SVG and non-image data URLs are refused.

### 6i. Education and work: any number of entries, with months

`PUT /api/profile/setup/step-2` already replaced whole lists; the page now
sends every entry it shows (up to 10 education and 10 work entries). Each entry
also carries an optional `startMonth` and `endMonth` (1-12) next to
`startYear` and `endYear`. Months are stored in new `user_education` and
`user_employment` columns (`start_month`, `end_month`, smallint, CHECK 1-12;
migration `20261023090000_profile_entry_months`). A missing end year still
means "current". An end that is before the start (compared as year and month,
a missing month read as January for the start and December for the end) is
refused with 400. `GET /api/profile/setup` and every save response return the
months, `null` when not set.

### 6j. Resume upload and storage: `/api/profile/resume`

Session required. `multipart/form-data` with one file in the field `resume`:
PDF, `.docx` or `.txt`, at most 5 MB (413 above that). The type is decided from
the file's first bytes, not its name or `Content-Type`; a legacy `.doc`, an
image or a scanned PDF with no text gets a plain 400 message. The text is read
in memory and parsed with rules (no AI call). A readable resume is then stored
in `user_resumes` (one row per user, bytes in the database, deleted with the
account; a new upload replaces it; an unreadable file stores nothing). The
parsed fields are only a suggestion for the page to pre-fill empty fields; the
profile itself is saved by the normal steps. The response is the fields below
plus `file: { fileName, contentType, sizeBytes, uploadedAt }`:

```
{ fullName?, email?, location?, about?, linkedin?, portfolio?,
  education: [{ institution, level, degree?, startYear?, startMonth?, endYear?, endMonth?, grade? }],
  experience: [{ organisation, title, startYear?, startMonth?, endYear?, endMonth? }],
  skills: string[], languages: [{ name, level }] }
```
It never returns more than the profile allows (10 entries, 30 skills, 15
languages) and leaves a field out when the text does not say it. New
dependencies: `pdf-parse` (PDF) and `mammoth` (.docx), plus `@types/multer`.

The other routes act on the session's own resume only (no id in the path):
`GET /api/profile/resume` -> `{ file }` (`null` when none), `GET
/api/profile/resume/file` -> the file as an attachment (`nosniff`, `no-store`;
404 when none), `DELETE /api/profile/resume` -> 204. Migration
`20261023120000_user_resumes`.

### 6k. Organisation / institute profile: `GET` and `PUT /api/org/profile`

Session required, and the account must be an active organisation or
institution (RbacGuard, `account-types:institution+organization`). There is no id
in the path: the target is the caller's own active admin membership, so one
admin can never read or write another organisation.

`GET` returns `{ kind, id, name, domain, status, verified, statusReason,
profile: { about, city, website, linkedinUrl, contactEmail, tagline, industry,
sizeBand, foundedYear, address, state, establishedYear, accreditation },
completeness: { percent, missing: [] } }`. Fields of the other kind come back
`null`. `PUT` takes any subset: an omitted field is left alone, an empty string
clears it. Company-only fields (`tagline`, `industry`, `sizeBand`, `foundedYear`,
`address`) and institute-only fields (`state`, `establishedYear`,
`accreditation`) are refused with 400 for the wrong kind. `website` and
`linkedinUrl` must be absolute http(s) URLs, `sizeBand` is one of `1-10`,
`11-50`, `51-200`, `201-500`, `501-1000`, `1000+`, and years run from 1800 to
this year. "Complete" means about, city, website, industry and size for a
company, and about, city, state and website for an institute. The logo is not
part of this (`logo_url` is a 500-character URL column; file upload is a later
step). Web screen: `/org/profile-setup`, where org sign-in now lands.

### 6l. Platform admin: sign-in and review, `/api/platform/*`

Platform admins are rows in `platform_admins`, not users. Their credential is a
token with audience `platform_admin`, in the `i2hub_pa` cookie or a Bearer
header; a user session never works here and the reverse. Seed or create the
admin row first (there is no sign-up).

| Route | What it does |
|---|---|
| `POST /api/platform/login` | `{ email, password }`. 200 sets the cookie and returns the token; 401 with one fixed message for a wrong password, unknown email or suspended admin. Shares the login rate limit; writes a `login` audit row. |
| `POST /api/platform/logout` | Clears the cookie (204). |
| `GET /api/platform/organisations` | Companies and institutes together, newest first. Query: `status` (`pending_approval`, `approved`, `rejected`, `suspended`), `kind` (`organization`, `institution`), `q` (name or domain), `page`, `pageSize` (max 100). |
| `POST /api/platform/organisations/:kind/:id/decision` | `{ action, reason? }` with action `approve`, `reject`, `suspend` or `reinstate`. |

Allowed moves: pending or rejected can be approved; pending can be rejected;
approved can be suspended; suspended can only be reinstated. Anything else is
409. `reject` and `suspend` need a `reason` (400 without one); it is stored in
`rejection_reason` and shown to the organisation on its profile page. Approve and
reinstate clear it. Every decision writes an `audit_log` row (action `approve`,
`reject` or `suspend`, actor type `admin`, the old and new status) in the same
transaction as the status change. Not built yet: the email to the organisation
about a decision (only OTP emails exist today) and an admin screen; the review is
API-only for now. Organisations approve themselves through the work-email code, so
this queue is for rejecting, suspending and reconsidering.

### 6m. Organisation and institution pages are visible to every signed-in user

Product decision: the page of an approved organisation or institution is open
to **all signed-in platform users** (individuals, organisations and
institutions alike). Only the **Dashboard and the account controls** (Edit page,
Sign out, completeness, status) belong to the page's own admin.

| Route | Who | What |
|---|---|---|
| `GET /api/pages/:kind/:slug` | any session | `kind` is `organization` or `institution`. Returns `{ kind, id, slug, name, type, domain, verified, profile, canManage }`. 404 for an unknown slug, a wrong kind, or a page that is not `approved` (pending, rejected, suspended and deleted pages are hidden, so a suspension takes the page down at once). No session is 401. |
| `GET /api/org/profile` | the page's own admin | Unchanged, plus `slug`. Still has the status, reason and completeness. |

The public response has no status, reason or completeness. `canManage` is true
only for the page's own admin, so the web page can point them at their dashboard.

Every page has a link: `/company/<slug>` for organisations and
`/institution/<slug>` for institutions. New sign-ups get the slug at
registration (the name in lower case with hyphens; a taken name becomes
`name-2`, `name-3`, ...). Migration `20261024100000_page_slugs` fills the slug of
older rows with the name plus the first six characters of the id. Letting an
admin choose or change the slug is not built.

Web: `/company/[slug]` and `/institution/[slug]` (Home and About only) and
`/org/landing` (the owner's own page plus the Dashboard tab) share one
component. Not built yet: finding pages (search or a directory), posts, Follow
and the feed.

### 6n. Test mailboxes in dev and staging (yopmail)

Organisation sign-up refuses public mailboxes (Gmail, Yahoo, throw-away
services such as yopmail). For testing, **dev and staging** can let named
domains through so a tester can read the code in an open inbox:

| Setting | Where | Value |
|---|---|---|
| `TEST_EMAIL_DOMAINS` (API) | local `.env`, staging compose | `yopmail.com` (comma separated, exact domains) |
| `APP_ENV` (API) | local `development`, staging compose `staging` | production must be `production` |
| `NEXT_PUBLIC_TEST_EMAIL_DOMAINS`, `NEXT_PUBLIC_APP_ENV` (web) | `frontend/web/.env.local`; the staging web image build args | baked in at build |

**Off by default and never in production:** with nothing set the list is empty,
and the API ignores the setting whenever `APP_ENV=production`, so copying the
staging settings to production changes nothing. Only the exact domain passes
(`evil.yopmail.com` and other throw-away domains stay refused). The API has the
final say; the web setting only stops the form refusing an address the server
accepts.

A test domain is shared by every tester, so each mailbox is registered under
its own organisation domain: `acme@yopmail.com` becomes `acme.yopmail.com`.
Without that, the second test organisation would be refused as a duplicate
domain. The same mailbox cannot register twice (409).

Staging: the compose default is `yopmail.com`; set `TEST_EMAIL_DOMAINS=` (empty)
in the VM `.env` to switch it off. The deploy workflow builds the web image with
`STAGING_TEST_EMAIL_DOMAINS` (default `yopmail.com`), so change both together.

---

## 7. Post attachments (M2-5-PST-03) — ✅ built (backend)

`POST`/`GET /api/posts/:postId/attachments`,
`GET /api/posts/:postId/attachments/:attachmentId/file` and
`DELETE /api/posts/:postId/attachments/:attachmentId`. Multipart field `file`,
PDF/DOCX/PPTX/XLSX/PNG/JPG/ZIP up to 50 MB (TC_POST_007). Every upload comes
back with `scanStatus: "pending"` and its download answers `409` until a
malware scanner exists, so the UI should show "not ready yet" rather
than a download link. Full contract, errors and open decisions:
[post-attachments.md](../features/post-attachments.md).

---

## 8. Organisation dashboard: `GET /api/org/dashboard` and `GET /api/org/verification` — ✅ built (backend)

Same access rule as `/api/org/profile` (an active organisation or institution
admin; no identifier accepted). Returns the signed-in admin's name and role,
the member count, post and draft counts, engagement totals, credit balance and
recent credit entries, the ten most recently changed posts, and a recent
activity feed built from `audit_log` and published posts. Everything is counted
for the caller's own account. `GET /api/org/verification` (same access rule)
returns the status, the team's reason, the verification method (work-email
domain), the first domain proof and the full decision history - read-only.
Full contracts, sources and pending decisions:
[org-dashboard.md](../features/org-dashboard.md).

---

## Known local-only issue (not blocking)

The Compose `identity-access` service passes `DATABASE_URL` through from the
root `.env`, which reads `localhost:5432`. That resolves correctly **on the
host** but resolves to the container itself **inside** the container, so
`docker compose up` crash-loops that one service with `P1001`. Local
development runs the API on the host instead, which is what the `.env` is
written for. Staging must either rewrite the host to `postgres` or set a
container-specific `DATABASE_URL`.

## 9. Open sign-up and the verified work-email tick (2026-11-26)

Any valid email can sign up and sign in (password, email code, Google) and can
register an individual, organisation or institution account. A person gets
the verified tick once they prove they own an email on a **work domain**: one
that is not on the `free_email_domains` list (free mailbox providers and
disposable inboxes, matched on label boundaries). Ownership is proved by the
sign-up code, a Settings code, or Google with `email_verified = true` (the `hd`
claim alone is never trusted).

The tick is the existing `verified` boolean on a person (feed author line,
people lists, search results, profile). Clients can never set it; other
people's email addresses are never sent to show it. It changes nothing but the
display.

### 9a. Settings -> Emails (`/api/account/emails`, session required)

| Method and path | Body | Answer |
|---|---|---|
| `GET /api/account/emails` | - | `EmailsView` |
| `POST /api/account/emails` | `{ "email": "asha@iitm.ac.in" }` | `EmailsView`; a 6-digit code is sent to the address |
| `POST /api/account/emails/:id/resend` | - | `{ "message": "Verification code sent" }` |
| `POST /api/account/emails/:id/verify` | `{ "code": "123456" }` | `EmailsView` (the tick may now be on) |
| `POST /api/account/emails/:id/primary` | `{ "password": "..." }` | `EmailsView`; the address becomes the sign-in email |
| `DELETE /api/account/emails/:id` | - | `EmailsView` (the tick goes unless another work email remains) |

```jsonc
// EmailsView
{
  "emails": [
    { "id": "uuid", "email": "asha@gmail.com", "isPrimary": true, "isVerified": true,
      "verifiedAt": "2026-11-26T09:00:00.000Z", "workDomain": false },
    { "id": "uuid", "email": "asha@iitm.ac.in", "isPrimary": false, "isVerified": true,
      "verifiedAt": "2026-11-26T09:05:00.000Z", "workDomain": true }
  ],
  "verified": true,
  "verifiedDomain": "iitm.ac.in"
}
```

Errors: `400` invalid address or code; `401` wrong code (attempts left);
`403` removing the sign-in email or the last verified one, making an
unverified address primary, wrong password, or a Google-only account;
`404` not your address; `409` already on your account, used by another
account, or already verified; `429` too many codes or more than 10 adds a day.
At most 5 secondary addresses.

### 9b. The free-mail list

`free_email_domains (domain, kind)` with `kind` `free` or `disposable`. Edit it
with SQL; within five minutes the worker re-checks every affected tick (a
domain added to the list removes the tick from people who earned it there; a
domain removed lets them earn it). Every grant and loss writes an
`audit_log` row (`verified_badge_granted` / `verified_badge_revoked`, actor
`system`).
