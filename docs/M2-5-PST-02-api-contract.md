# M2-5-PST-02 — Post catalog & credit pre-flight API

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
  `apiClient` in `apps/web/src/lib/api/client.ts` already sends it via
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

- `types` — always **15** entries.
- `domains` — always **4** entries.

### Fields

| Field | Type | Notes |
|---|---|---|
| `types[].id` | `string` | **The machine key.** One of the 15 codes below. Use this everywhere — in state, in payloads, in analytics. |
| `types[].label` | `string` | Display text only. May change; never match on it. |
| `types[].domain` | `string` | Matches a `domains[].id`. Group or filter by this. |
| `domains[].id` | `string` | Group key. |
| `domains[].label` | `string` | Group heading. |
| `domains[].blurb` | `string` | Short line under the heading. |

### The 15 codes

```
ug_stem_project     pg_project          thesis              research_paper
startup_idea        startup_venture     problem_statement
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
  -f - < scripts/grant-credits.sql
```

These grants land as `reason: 'dev_seed'` rows and show up in the wallet
history as "Credits added".

---

## 5. Error states

| Status | When | Body |
|---|---|---|
| `401` | Pre-flight called with no session, or an expired/forged token. | `{ "message": "Session Expired - Please Login Again" }` |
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

`getErrorMessage()` / `isApiError()` from `apps/web/src/lib/api/client.ts` already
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
  | 'startup_idea' | 'startup_venture' | 'problem_statement'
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

export interface CreditPreFlight {
  accountType: AccountType;
  balance: number;
  canPublish: boolean;
  reason: 'INSUFFICIENT_CREDITS' | null;
}
```

Suggested client wrapper:

```ts
// apps/web/src/lib/api/posts.ts
import { apiClient } from './client';
import type { CreditPreFlight, PostCatalog } from './posts.types';

export async function fetchPostCatalog(): Promise<PostCatalog> {
  const { data } = await apiClient.get<PostCatalog>('/api/posts/types');
  return data;
}

export async function fetchCreditPreFlight(): Promise<CreditPreFlight> {
  const { data } = await apiClient.get<CreditPreFlight>(
    '/api/posts/credits/check',
  );
  return data;
}
```

---

## 7. Replacing the hardcoded list

`apps/web/src/components/landing/content.ts` exports `POST_DOMAINS`, a hardcoded
copy of these types, and `apps/web/src/app/create/page.tsx` renders from it. Both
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
