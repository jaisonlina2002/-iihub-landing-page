# In-app applications

An individual applies to a post published by an organisation or institution
account. Free, one application per person per post. The receiving admin reads
the applicant's live profile resume; nothing is emailed anywhere, because no
notification system exists yet — the status changes on the applicant's own
`/applications` page only.

## Rules

- Entities only: the author account type must be `organization` or
  `institution` (checked with the post, in one place — `findApplicablePost`
  in the service).
- Published, not deleted; the same visibility as reading the post in the feed.
- One application per person per post (`UNIQUE(post_id, applicant_id)`).
- Applications close once the post's `applyBy` date passes (date-only
  `YYYY-MM-DD` in `details`). Applying after that is a 422.
- The applicant needs a resume on their profile (`user_resume`); without one,
  apply is refused with a message pointing at profile setup.
- The resume is never copied into the application row. The receiving admin
  streams the applicant's live profile resume (`GET
  /api/applications/:id/resume`) — exactly the same bytes, same limit, same
  access rules as anywhere else we show it.
- Withdrawn applications never appear to the receiving admin; the applicant
  still sees their own row with status `withdrawn`.
- Individuals cannot receive applications on their own posts.
- Credits are never involved.

## Status ladder

`submitted` → the admin may set `shortlisted` or `rejected` (toggleable in
either direction). `withdrawn` is terminal and applicant-only. An admin may
not act on a withdrawn application (409). An applicant may withdraw only
while `submitted` or `shortlisted` (against a `rejected` application, 409).

## Routes

| Method | Path | Who | Body / answer |
|---|---|---|---|
| `GET` | `/api/applications/state?postId=` | individual | `{ applicable, applied, status, closed, hasResume }` — everything the detail page needs |
| `POST` | `/api/applications` | individual | `{ postId, note? }` → `201 { status: 'submitted' }`. 403 non-individual, 404 post missing/not published/not entity, 409 duplicate, 422 applyBy passed or no resume |
| `GET` | `/api/applications/sent` | individual | `{ applications: [...] }` newest first, ≤ 50, no total |
| `POST` | `/api/applications/:id/withdraw` | applicant | `{ id, status }`. 409 `withdrawn`, 409 against `rejected` |
| `GET` | `/api/applications/received` | active org/institution admin | `{ applications: [...] }` ≤ 50, newest first, `withdrawn` filtered out; includes `hasResume` |
| `PATCH` | `/api/applications/:id` | receiving admin | `{ status: 'shortlisted' \| 'rejected' }`. 404 not their account's post, 409 if applicant has withdrawn |
| `GET` | `/api/applications/:id/resume` | receiving admin | the applicant's live resume, as a download. 404 not theirs / resume deleted |

## Scale

Reads are bounded (50 rows, newest first). Indexes: `(post_id)`,
`(applicant_id)` and the unique `(post_id, applicant_id)` guard the lists and
the duplicate check; no `count(*)` anywhere.

## Audit

`application_create`, `application_withdraw`, `application_status`
(USER_ACTIONS) — actor is the acting user, entity is `post_application`.

## Testing

`src/applications/applications.service.spec.ts` (27 cases, mocked Prisma) and
`src/applications/applications.http.spec.ts` (CI-only, requires Postgres and
Redis).
