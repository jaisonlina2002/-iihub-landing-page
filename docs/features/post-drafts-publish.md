# Post drafts and publish API (M2-5-PST-05)

For the UI work in PST-06 (editor) and PST-07 (draft list and resume).
All routes need a signed-in session (cookie). The account (individual,
organization or institution) is taken from the session on the server; never
send an account id or a balance.

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/posts/drafts` | Create a draft. Only `postType` is required. |
| GET | `/api/posts/drafts?limit=20&offset=0` | The account's own drafts, newest edit first (`limit` max 50). |
| GET | `/api/posts/published?limit=20&offset=0` | The account's own published posts, newest first, each with `likes`, `comments` (not deleted) and `reshares`; answers `{ posts, total }`, paged like drafts. |
| GET | `/api/posts/:postId` | One post of the account (resume a draft, or open a published post to edit it). |
| PATCH | `/api/posts/:postId` | Edit a draft **or the account's own published post** (the live post changes in place). `expectedVersion` is required. |
| DELETE | `/api/posts/:postId` | Throw a draft away (204). Only a draft can go; a published post answers 409. |
| POST | `/api/posts/:postId/publish` | Publish and spend exactly one credit. |

`postType` is one of the 16 codes: `ug_stem_project`, `pg_project`, `thesis`,
`research_paper`, `startup_idea`, `startup_venture`, `problem_statement`, `event`,
`internship_opening`, `job_opening`, `freelance_gig`, `mentor_opportunity`,
`hackathon`, `challenge_competition`, `funding_opportunity`, `lab_resource`.

## Post shape

```json
{ "post": { "id": "uuid", "accountType": "individual", "postType": "hackathon",
  "status": "draft", "title": "...", "body": "...", "details": {},
  "version": 1, "publishedAt": null, "createdAt": "...", "updatedAt": "..." } }
```

Draft list: `{ "drafts": [post, ...], "total": 3 }`.

## Editing a draft or a published post

Send the `version` you loaded as `expectedVersion`. Each save raises the
version by one. If the post changed elsewhere (another tab, a publish) the
answer is **409** and nothing is overwritten: reload, then re-apply. Keep what
the person typed on screen while you do.

A published post edits the same way and stays published: the change is live at
once, `publishedAt` keeps its original time, and **no credit is spent** (only
the publish moment spends one). A live post keeps the bar it passed at
publish: blanking `title` or `body` is answered **422** with the same
`{ message, missing }` shape as publish, and the post keeps its old words.

## Publishing

`POST /api/posts/:postId/publish` (no body) answers 200 with
`{ "post": {...}, "charged": true }`. Calling it again is safe: you get the
same post with `"charged": false` and no second debit.

| Status | Meaning | What to show |
|---|---|---|
| 402 | `{ code: "insufficient_credits", balance }` | Zero-credit state and top-up; the draft stays a draft. |
| 422 | `{ message, missing: ["title" \| "body"] }` | Which fields to complete. |
| 404 | Not found, or not this account's post | Treat as missing. |
| 409 | Edit conflict (the version moved), or deleting a published post | Reload. |

Saving, editing and resuming a draft — and editing a published post — never
touch credits. Publish writes the status change and the ledger row
(`amount -1`, `reason publish`) in one transaction: a failure rolls both back.

## Open points

- Required fields at publish are `title` and `body` for every type, from the
  prototype ("add a title and description"). Product has not documented
  type-specific rules; add them in `PUBLISH_REQUIRED_BY_TYPE`
  (`src/post/post-types.ts`).
- `details` is a free-form object (max 50 KB) until PST-02's catalog defines
  the per-type fields.
- Files are uploaded to a draft with `POST /api/posts/:postId/attachments`
  (PST-03), so create the draft first.
