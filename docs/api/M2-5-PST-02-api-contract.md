# M2-5-PST-02 — Post catalog & credit check API

**Task:** M2-5-PST-02 (Sprint 5, Post Module)
**Audience:** the UI developer building the create-post screen
**Status:** implemented, tests green

---

## 1. What these endpoints are for

Two read-only endpoints back the create-post screen:

| Endpoint | Answers |
|---|---|
| `GET /api/posts/types` | *What kinds of post can be created?* |
| `GET /api/posts/credits/check` | *May the signed-in account publish right now?* |

Neither endpoint creates, edits or publishes anything. They are safe to call on
page load and on every navigation.

---

## 2. Conventions

- **Base URL** — `NEXT_PUBLIC_API_URL` (defaults to `http://localhost:4000`).
- **Authentication** — the session is an **httpOnly cookie**. The existing
  `apiClient` in `frontend/web/src/shared/api-client/client.ts` already sends it via
  `withCredentials: true`. **Do not add an `Authorization` header.**
- **Neither endpoint takes any parameters.** No query string, no body. A
  parameter is not merely ignored — it is rejected with `400`. See §5.
- **Currency is "credits"**, matching the backend (`credit_ledger`,
  `credit_balances`). Please use *credits*, not "tokens" or "coins".

---

## 3. `GET /api/posts/types`

Public. No cookie required, so the picker can render for signed-out visitors and
for accounts with no credits.

### Response — `200 OK`

```json
{
  "types": [
    {
      "id": "ug_stem_project",
      "label": "UG STEM Project",
      "domain": "academic_research"
    },
    {
      "id": "problem_statement",
      "label": "Problem Statement",
      "domain": "ventures_innovation"
    }
  ],
  "domains": [
    {
      "id": "academic_research",
      "label": "Academic and Research",
      "blurb": "Work that deserves to be found and credited."
    }
  ]
}
```

- `types` — always **16** entries.
- `domains` — always **4** entries.

### Fields

| Field | Type | Notes |
|---|---|---|
| `types[].id` | `string` | **The machine key.** One of the 16 codes below. Use this everywhere — in state, in payloads, in analytics. |
| `types[].label` | `string` | Display text only. May change; never match on it. |
| `types[].domain` | `string` | Matches a `domains[].id`. Group or filter by this. |
| `domains[].id` | `string` | Group key. |
| `domains[].label` | `string` | Group heading. |
| `domains[].blurb` | `string` | Short line under the heading. |

### The 16 codes

```
ug_stem_project     pg_project          thesis              research_paper
startup_idea        startup_venture     problem_statement   event
internship_opening  job_opening         freelance_gig       mentor_opportunity
hackathon           challenge_competition  funding_opportunity  lab_resource
```

> **Key by `id`, never by `label`.** The previous UI hardcoded this list and its
> labels drift over time (the `problem_statement` label was
> `Problem Statement/Corporate Bounty` before the team shortened it to
> `Problem Statement`). The `id` is enforced by a database
> `CHECK` constraint and will not change.

---

## 4. `GET /api/posts/credits/check`

Requires a session. Answers for **whichever account the session resolves to** —
you never pass an account id.

### Response — `200 OK`

```json
{
  "accountType": "individual",
  "balance": 3,
  "canPublish": true,
  "reason": null
}
```

```json
{
  "accountType": "individual",
  "balance": 0,
  "canPublish": false,
  "reason": "INSUFFICIENT_CREDITS"
}
```

| Field | Type | Notes |
|---|---|---|
| `accountType` | `'individual' \| 'organization' \| 'institution'` | |
| `balance` | `number` | Whole credits. `0` for a brand-new account. |
| `canPublish` | `boolean` | **Render the Publish button from this.** |
| `reason` | `string \| null` | `null` when `canPublish` is true. |

### What the UI should do

- `canPublish === true` → enable Publish.
- `canPublish === false` → **disable** Publish and explain. Do **not** show an
  error: a zero-credit account is a normal state, not a failure.
- **Drafts are free.** A zero-credit user must still be able to save a draft, so
  only gate the publish action.
- For an `organization` or `institution` account, the balance belongs to the
  organisation, not to the person signed in. Consider saying so in the label
  (e.g. "Organisation credits").

> A `200` with `canPublish: false` is the explicit zero-credit state the task
> requires. It is deliberately **not** an error response.

---

## 4b. `GET /api/posts/credits/history` (Wallet, M2-5-PST-04B)

Requires a session. Read-only: the ledger for the account the session resolves
to — a person sees their own rows; an organisation/institution admin sees the
organisation's rows, never their personal ones. There is deliberately **no**
endpoint that writes to the ledger; credits are added by hand by the team
(until online payment lands).

### Query

| Param | Meaning |
|---|---|
| `limit` | Page size. `<= 0` serves 1 row; anything above **50** is capped at 50. Non-numeric → `400`. |
| `offset` | Rows to skip. `0` for the first page. |

### Response — `200 OK`

```json
{
  "accountType": "individual",
  "balance": 2,
  "total": 12,
  "entries": [
    {
      "id": "0b9f…",
      "amount": -1,
      "reason": "publish",
      "postId": "7c31…",
      "postTitle": "My project",
      "createdAt": "2026-10-31T09:00:00.000Z"
    },
    {
      "id": "44d2…",
      "amount": 3,
      "reason": "dev_seed",
      "postId": null,
      "postTitle": null,
      "createdAt": "2026-10-30T18:00:00.000Z"
    }
  ]
}
```

| Field | Type | Notes |
|---|---|---|
| `accountType` | `'individual' \| 'organization' \| 'institution'` | The side the ledger belongs to. |
| `balance` | `number` | Whole credits. |
| `total` | `number` | Entries for this account **across all pages**; "load more" stops at it. |
| `entries` | `object[]` | **Newest first.** |
| `entries[].reason` | `string` | `publish \| top_up \| dev_seed \| refund \| adjustment`. |
| `entries[].postTitle` | `string \| null` | Set only for `publish` rows. |

`createdBy` (who granted the credits) is deliberately never returned — that is
internal team information, not the wallet user's.

### Suggested wording for the wallet screen

`publish` → "Published a post" (+ post title when present), `top_up` /
`dev_seed` → "Credits added", `refund` → "Refund", `adjustment` →
"Adjustment". Amounts: negative is money spent, show `+` for gains.

### Adding credits by hand (online top-up not integrated yet)

With the account owner's email and the amount:

```
docker exec -i <postgres-container> psql -U <pg-user> -d <db> \
  -v ON_ERROR_STOP=1 -v account_email=<email> -v amount=<n> \
  -f - < database/ops/grant-credits.sql
```

These grants land as `reason: 'dev_seed'` rows and show up in the wallet
history as "Credits added".

---

## 5. Error states

| Status | When | Body |
|---|---|---|
| `401` | Credit check called with no session, or an expired/forged token. | `{ "message": "Session Expired - Please Login Again" }` |
| `400` | **Any** query parameter on `credits/check`, or a non-numeric `limit`/`offset` on `credits/history`. | `{ "statusCode": 400, "message": ["property accountId should not exist"], "error": "Bad Request" }` |
| `403` | An organisation/institution account with no active membership. | `{ "statusCode": 403, "message": "You do not have permission to perform this action", "error": "Forbidden" }` |

### Why `400` on parameters

There is no `accountId`, `balance` or `accountType` parameter by design. The
balance is read from the caller's own session, so the endpoint cannot be pointed
at another account. If the request still carries a query string, it is rejected
outright rather than quietly ignored — this makes the guarantee testable.

**Practical note:** do not append tracking parameters (`?utm_source=…`) to these
URLs.

### Handling errors

`getErrorMessage()` / `isApiError()` from `frontend/web/src/shared/api-client/client.ts` already
normalise every failure to an `ApiError` with a `status`.

| Status | Suggested UI |
|---|---|
| `401` | Session gone — send the user to sign in. |
| `400` | Programming error — log it; do not show to the user. |
| `403` | Account cannot post — show the permission message. |

---

## 6. TypeScript types

```ts
export type PostTypeCode =
  | 'ug_stem_project' | 'pg_project' | 'thesis' | 'research_paper'
  | 'startup_idea' | 'startup_venture' | 'problem_statement' | 'event'
  | 'internship_opening' | 'job_opening' | 'freelance_gig'
  | 'mentor_opportunity' | 'hackathon' | 'challenge_competition'
  | 'funding_opportunity' | 'lab_resource';

export type PostDomainId =
  | 'academic_research' | 'ventures_innovation'
  | 'talent_opportunities' | 'ecosystem_enablement';

export interface PostType {
  id: PostTypeCode;
  label: string;
  domain: PostDomainId;
}

export interface PostDomain {
  id: PostDomainId;
  label: string;
  blurb: string;
}

export interface PostCatalog {
  types: PostType[];
  domains: PostDomain[];
}

export type AccountType = 'individual' | 'organization' | 'institution';

export interface CreditCheck {
  accountType: AccountType;
  balance: number;
  canPublish: boolean;
  reason: 'INSUFFICIENT_CREDITS' | null;
}
```

Suggested client wrapper:

```ts
// frontend/web/src/features/post/api/posts.ts
import { apiClient } from './client';
import type { CreditCheck, PostCatalog } from './posts.types';

export async function fetchPostCatalog(): Promise<PostCatalog> {
  const { data } = await apiClient.get<PostCatalog>('/api/posts/types');
  return data;
}

export async function fetchCreditCheck(): Promise<CreditCheck> {
  const { data } = await apiClient.get<CreditCheck>(
    '/api/posts/credits/check',
  );
  return data;
}
```

---

## 7. Replacing the hardcoded list

`frontend/web/src/features/landing/content.ts` exports `POST_DOMAINS`, a hardcoded
copy of these types, and `frontend/web/src/app/create/page.tsx` renders from it. Both
should switch to the API. That cleanup is **M2-5-PST-06A**, but it is only safe
once the UI keys on `id` instead of `label`.

Until then, treat `POST_DOMAINS` as **deprecated** and do not add types to it.

---

## 8. Not covered here

Deliberately out of scope for PST-02, so nobody assumes otherwise:

- **Creating, saving or publishing a post** — PST-03/05.
- **Charging credits** — happens on publish, not here. One publish costs one
  credit, enforced by the database.
- **Top-ups** — Module 7 / Razorpay, not Sprint 5.
- **Attachment upload** — PST-04; storage (MinIO/S3) is not provisioned yet.

---

## 9. Feed — published posts (M2-5-PST-09)

Addition on top of the same catalog, implemented in Sprint 5. Every signed-in
member can read **every published, not-deleted post of every account**; drafts
of nobody. The visibility rule lives in exactly one function
(`canViewPublished` in `src/posts/feed.service.ts`), so a future product
decision on privacy changes it in one place and nowhere else.

### Routes — all three need a live session

| Endpoint | Answers |
|---|---|
| `GET /api/feed?limit=&offset=&domain=&type=` | The published-feed page |
| `GET /api/feed?account=mine&limit=&cursor=` | One account's own posts (see below) |
| `GET /api/feed/:postId` | One published post, full body + attachment metadata |
| `GET /api/feed/:postId/attachments/:attachmentId/file` | The file itself, only after a clean scan |

### Query parameters

| Name | Rule |
|---|---|
| `limit` | Whole number; values outside `1..50` are clamped into `1..50` (`limit=0` serves one row, `limit=500` behaves as 50). |
| `offset` | Whole number, default `0`; negative behaves as `0`. Only the global page uses it. |
| `domain` | Optional; must be a real catalog domain id (`academic_research`, `ventures_innovation`, `talent_opportunities`, `ecosystem_enablement`) or `400`. Filters the post types that belong to the domain. |
| `type` | Optional; must be a real post type code or `400`. |
| `account` | Optional; only `mine` is accepted, anything else is `400`. Scopes the page to the viewer's own account. |
| `cursor` | Optional opaque keyset cursor from a previous `account=mine` page, max 120 chars. **Only valid with `account=mine`** — sent anywhere else it is `400`, never silently ignored. A cursor this endpoint did not issue is also `400`. |

Anything not declared above (`accountId`, `authorId`, …) is rejected `400` by
the same forbid-non-whitelisted rule as credits/check.

### Response of the page — `200 { posts: FeedItem[], total }`

`total` is the count of published posts matching the filters, across all pages;
"load more" stops at it. Posts are **newest first** (`published_at` desc, the
`posts_feed_published_idx` serves this directly).

| FeedItem field | Shape |
|---|---|
| `id` | uuid |
| `postType` | catalog type code |
| `accountType` | `'individual' \| 'organization' \| 'institution'` |
| `title`, `excerpt` | `string \| null`. `excerpt` is the body shortened to 280 characters (an ellipsis marks truncation); the full body only comes back per post. |
| `tags` | `string[] \| string \| null` — **as saved**. The web reads it with `tagsOf()` (`frontend/web/src/features/post/api.ts`), which already handles both a list and the comma-joined string the create page writes. |
| `publishedAt` | ISO timestamp |
| `author` | `{ displayName: string, avatarUrl: string \| null, profile?: AuthorProfile \| null, logoUrl: string \| null, verified: boolean }` - `profile` only on **individual** accounts (see below). |
| `mine` | `boolean` - the server's own `currentUserId === post.authorId` for **this** reader. Neither id is ever sent; the flag lets the web show Edit on the author's own card alone. Absent on older servers (the web then treats every post as not mine). |

### `author` resolution

An **individual** post carries the person's full name and avatar, with
`logoUrl: null` and `verified: false` — a person has no entity verification.
An **organisation** or **institution** post carries the body's display name
(organisation legal name / institution name), no avatar, the body's `logoUrl`,
and `verified` read from `organizations.verified` / `institutions.verified`
(the work-email domain approval). The web draws the verified tick from this
field alone — never from "the author is an organisation".

### The account's own feed — `GET /api/feed?account=mine`

Answers `200 { posts: FeedItem[], nextCursor: string | null }` — **no
`total`**. The page is one account's published posts (a person's own, or their
organisation's / institution's), newest first, walked by keyset cursor:

- The account is resolved from the session alone (active membership of any
  role for an organisation/institution; never from the query string). No row
  to read as — deleted user, removed membership — is `403`, not a silent empty
  page.
- `nextCursor` is an opaque `base64url("<epoch ms>|<post id>")` naming the
  last row served; the next request with it returns rows strictly after that
  position in `(published_at desc, id desc)`. `null` means no more rows.
- "Is there more?" is the one row beyond `limit` (`take: limit + 1`), so the
  route never runs a `count(*)`. Served by `posts_account_published_idx`
  (migration `20261105100000`): equality prefix + partial predicate + full
  `ORDER BY` including the `id` tie-break, so each page is an index scan with
  no sort node. **Scale note: `EXPLAIN (ANALYZE, BUFFERS)` at ≥ 1M rows was
  not measured for this index.**
- `domain`/`type` filters work here too; `offset` does not (it is ignored by
  this scope — cursor only).

### `author.profile` — the public profile for the left drawer

An **individual** account additionally carries `profile`, so the card's left
drawer opens straight into the author's full profile with no second request:

```jsonc
"author": {
  "displayName": "Asha Rao",
  "avatarUrl": null,
  "profile": {            // object | null, individual accounts only
    "username": "asha.r",        // string | null
    "bio": "Builds soil sensors", // string | null, capped at 500 characters
    "location": "Patna",         // string | null
    "skills": ["IoC"],           // up to 12
    "portfolioUrl": "https://…", // string | null
    "socialLinks": { "linkedin": "https://…" }, // https URLs only, up to 8
    "roles": ["Student & Researcher"],          // profile-setup personas, up to 5
    "institution": "IIT Patna",  // string | null
    "verified": false            // the verification badge
  }
}
```

The block is **exactly as public as the profile's visibility switch**: a
`public` profile returns the object (empty fields stay `null`/`[]`/`{}`), a
`private` or `custom` profile returns `null` (the audience rules of `custom`
are not re-evaluated per reader — the feed errs on showing less, never more),
and organisations/institutions never carry the key. No email, phone or any
other contact data is part of it, whatever `hideContactInfo` says. Absent on
older servers; the web then falls back to the compact author line.

### Single post — `GET /api/feed/:postId`

`200` with everything above plus `body` (the full text) and `attachments`
(metadata only, same shape as the drafts attachment list, including
`scanStatus`). `404` when the id is unknown, **is a draft** (even the owner's
own draft — drafts are read through `GET /api/posts/:postId`), **or was
deleted** — the same message in all three cases, so ids cannot be probed. A
malformed uuid is `400`.

### Attachment file — `GET /api/feed/:postId/attachments/:attachmentId/file`

- `200` binary (StreamableFile, `nosniff`, `no-store`) — only when the file has
  scanned **clean**.
- `409` when the scan is still pending (with no real scanner wired, this is
  always the answer for newly uploaded files — see the scanner note below).
- `404` when the attachment belongs to another post, or the post is not
  published.

Metadata (names, sizes, scan statuses) is always listed in the single-post
response; only the **file body** is gated on the scan.

### Never returned

Drafts and deleted rows; author email or phone; internal account ids
(`accountId`, `authorId`, `createdBy`) — only the display name, avatar, and
the public half of the profile (`author.profile`, public visibility only).

### Signed out

`401` on all three routes without a session, exactly like the other post
routes. Anonymous visitors cannot read the feed (open product question below).

### Open product questions (recorded, deliberately NOT guessed)

1. **Everyone vs connections only** — today everyone signed in sees everything.
2. **`profile_visibility`** — should account privacy settings hide posts?
3. **Ranking** — anything beyond newest-first?
4. **Hide / report / delete** — how readers (and moderators) can act on a post.
5. **Organisation posts** — shown under the organisation's name: yes today; is
   that the intent?
6. **Anonymous visitors** — can someone not signed in read the feed? Today: no
   session, no feed (401).

