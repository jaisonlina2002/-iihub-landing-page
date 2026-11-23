# Organisation dashboard

The workspace an organisation or institution admin manages their presence
from. Built in phases on branch `feature/S6-org-foundation`. Every figure on it
comes from the database for the admin's own account; nothing is estimated or
mocked, and features that do not exist yet are shown as **Pending** with the
reason, never as working pages.

## Status by phase

| Phase | Scope | Status |
|---|---|---|
| 2 - Foundation | Workspace layout and sidebar, overview page, `GET /api/org/dashboard` | ✅ built |
| 3 - Organisation | Verification status page and `GET /api/org/verification`; read-only profile page inside the workspace | ✅ built |
| 5 - Posts | My posts and Drafts lists; creating, editing and publishing as the organisation goes through the shared composer (`/create`), which resolves the account from the session | ✅ built |
| Feed | `/org/feed`: the account's own posts (`account=mine`, keyset cursor, no total) and the platform's global feed as "All posts" | ✅ built |
| 7 - Settings | Account and security settings (no backend change: reuses `/api/org/profile`, `/api/auth/me` and `/api/account/*`) | ✅ built (preferences pending) |
| 8 - Applications | In-app applications between individuals and entity posts: `POST/GET /api/applications/*`, free to apply, one per person per post, `submitted → shortlisted → rejected` (applicant withdraws; withdrawn never appears to the receiver), written contract in `docs/features/post-applications.md` | ✅ built |
| 7 - Logo upload (organisations & institutions) | Settings → Account "Page logo" card: upload, status, remove; PNG/JPG ≤ 2 MB; bytes go through the same pipeline as attachments (quarantine → scan), never served anywhere until a scan reports clean; today's scanner is `UnavailableMalwareScanner`, so stored logos stay pending and pages keep the initials | ✅ built (waiting on scanner) |
| 6 - Academic (institutions) | Departments and Courses & programmes for the institution workspace: `GET/POST/PATCH/DELETE /api/institution/academic/*`, 50 departments / 200 courses (server-enforced), programmes public on the institution's About tab | ✅ built |
| Team, documents, notifications | see "Pending decisions" | blocked |

## Layout

`frontend/web/src/features/organization/components/OrgWorkspace.tsx` renders the grouped sidebar
(Overview, Organisation, Team management, Posts & activities, Applications,
Communication, Settings) **inside** `<AppShell variant="org">`, so
the top bar and every individual user's screen are unchanged. Groups collapse;
below the `lg` breakpoint the sidebar becomes a "Dashboard menu" toggle. Only
built pages are links. Organisations: Dashboard, Feed, Organisation profile,
Verification status, Create post, My posts, Drafts, Applications, Account
settings, Security settings. Institutions additionally get an Academic group
after the profile
pages: Departments (`/org/departments`) and Courses & programmes
(`/org/courses`). Each pending item is disabled, badged "Pending" and carries
its reason for screen readers.

## API: `GET /api/org/dashboard`

Session required; the account must be an **active** organisation or
institution (`RbacGuard`, `account-types:institution+organization` - the same
rule as `/api/org/profile`). No identifier is accepted - any query parameter is
a 400 - because the account is the caller's own active admin membership.

```jsonc
{
  "kind": "organization",              // or "institution"
  "accountId": "uuid",                 // the organisation / institution id
  "viewer": { "name": "Priya Raman", "designation": "Head of HR", "role": "admin" },
  "members": { "active": 1 },
  "posts": { "published": 2, "drafts": 3 },
  "engagement": { "likes": 4, "comments": 2, "reshares": 1 },
  "credits": {
    "balance": 14,
    "recent": [ { "amount": -1, "reason": "publish", "postId": "uuid", "createdAt": "..." } ]   // newest 5
  },
  "recentPosts": [                     // newest change first, max 10, deleted posts excluded
    { "id": "uuid", "title": "...", "postType": "internship_opening", "status": "published",
      "updatedAt": "...", "publishedAt": "...", "likes": 3, "comments": 0, "reshares": 1 }
  ],
  "activity": [                        // newest first, max 10
    { "kind": "post_published", "at": "...", "postId": "uuid", "title": "..." },
    { "kind": "suspended", "at": "...", "reason": "..." }
  ]
}
```

| Field | Source |
|---|---|
| `members.active` | active rows in `org_members` / `institution_members` |
| `posts`, `recentPosts`, `engagement` | `posts` of this account (not deleted), `post_likes`, `post_reshares`, `post_comments` (deleted comments excluded) |
| `credits` | `credit_balances` view and `credit_ledger` of this account |
| `activity` | `audit_log` rows about this organisation - `org_register`, `org_domain_verified`, `approve` (shown as `reinstated` when it reinstated a suspension), `reject`, `suspend` - plus published posts. Internal entries such as `org_duplicate_name_flag` are never shown. Profile edits are not audited today, so they do not appear. |

| Status | When |
|---|---|
| 401 | no session |
| 403 | individual account, or organisation/institution account that is not active |
| 404 | organisation account with no active admin membership |
| 400 | any query parameter |

## Pages

| Route | What it shows |
|---|---|
| `/org/dashboard` | Overview: summary cards, what needs attention, activity, posts, credits |
| `/org/profile` | Every saved profile field, read-only, in sections; **Edit profile** opens the existing three-step wizard at `/org/profile-setup` (full-screen onboarding, unchanged), which saves through `PUT /api/org/profile` |
| `/org/feed` | The account's own posts (`account=mine`, keyset cursor, no total line) and the global feed on "All posts"; header button opens the shared composer |
| `/org/posts` | The organisation's published posts, newest first, with likes, comments and reshares; 20 per page (`GET /api/posts/published`) |
| `/org/drafts` | The organisation's drafts, newest edit first, 20 per page (`GET /api/posts/drafts`); each draft resumes in the shared composer at `/create?draft=<id>` |

Individuals and organisations post through the **same** composer at
`/create`. The page learns the session kind from the credit check it always
runs (`GET /api/posts/credits/check` answered `accountType`), so there is no
extra request and nothing to forge: an organisation or institution session
gets the org top bar and returns to the org workspace on close, save and
publish; until the check answers, the person's routes stand. The backend
resolves the posting account from the session (an active `org_members` /
`institution_members` admin row); there is no organisation-specific posts
endpoint, and another organisation's admin gets a 404 - never a 403 - for a
post that is not theirs.
| `/org/settings/account` | The organisation account (name, type, work domain and its verification, status, contact email) and the admin's own sign-in details - the same tiles individuals use, with the **email locked** (may only move within the organisation's verified work domain - see security findings); plus the **Page logo** card: upload a PNG/JPG (≤ 2 MB), see its scan status, remove it. Stored but never shown while the malware scanner does not exist |
| `/org/settings/security` | The shared password card (`POST /api/account/password`; changing it signs out every other device), a note on signed-in devices, and the admin's real access and permissions |
| `/org/departments` | Institutions only (organisations see a locked card and the API answers 403): list, add, rename and remove departments (code + name, unique code per institution, 409 on a clash, 50 max). Removing one leaves its courses untouched - they become institution-wide |
| `/org/applications` | Received applications for this account's posts, grouped by post: applicant name, note, live resume link, Shortlist / Reject. Withdrawn applications are never listed. Both account kinds (organisations, institutions); individuals get 403 |
| `/org/courses` | Institutions only: list, add, edit and remove programmes (name, type: degree \| diploma \| certificate \| doctoral \| fellowship, duration from the approved fixed list, 200 max), optionally linked to a department; deleting a course is final |
| `/org/verification` | Current status and the team's reason, how verification works (work-email domain, no documents), domain proof date, full history. Read-only: nothing on it can change the status |

**Public pages** — an approved organisation or institution page shows its
**logo in the header** (`logoUrl`, only while a clean logo is stored) instead
of the initials tile; a pending or absent logo renders the initials. The
institution page (`/institution/<slug>`) additionally lists its programmes
on the **About tab**, grouped under a department (institution-wide
programmes last, name-sorted); only name, type and duration are shown. The
admin's own landing view renders the same block. The `GET /api/org/profile`
owner view and `GET /api/pages/:kind/:slug` public view both carry the list
(capped at 200, sorted by department then name); organisations carry an
empty list. Departments are never listed publicly. Logos are served at
`GET /api/pages/:kind/:slug/logo`, only once a malware scan reports clean —
with today's `UnavailableMalwareScanner` every upload stays in quarantine
and the initials stand.

## API: `GET /api/org/verification`

Same access rule and errors as `/api/org/dashboard`. Read-only; only the
platform team's `/api/platform/*` decision routes change the status.

```jsonc
{
  "kind": "organization",
  "status": "suspended",               // pending_approval | approved | rejected | suspended
  "verified": true,                    // the work-email domain was proven
  "domain": "acme.test",
  "statusReason": "Logo misuse",       // the platform team's reason, when rejected or suspended
  "method": "work_email_domain",       // the only approved method (M2-5-02)
  "registeredAt": "...",
  "domainVerifiedAt": "...",           // the FIRST domain proof; null if never
  "history": [                         // newest first, max 50; same audit actions as the dashboard feed
    { "kind": "suspended", "at": "...", "reason": "Logo misuse" },
    { "kind": "domain_verified", "at": "..." }
  ]
}
```

| `/applications` (person app) | The individual's own applications, newest first: the post (linked), the owner, the note, the status, and Withdraw (two-step) while `submitted` or `shortlisted`; rejected or withdrawn are final |

## Role and permission matrix (today)

Organisations have exactly **one admin** (enforced by the database since the
Sprint 4 schema; the Sprint 5 walk-through checks that a second admin is
refused). There are no owner/member/viewer roles yet; posting is therefore
limited to that one active admin (the approved rule is owner + admin once the
role model lands).

| Capability | Organisation admin | Individual user | Platform admin |
|---|---|---|---|
| View the dashboard and its figures | ✅ own organisation only | ❌ 403 | ❌ (own `/api/platform/*` routes) |
| Edit the organisation profile | ✅ own | ❌ | ❌ |
| Create, edit and publish posts | ✅ own organisation only | ✅ own | ❌ |
| Manage departments and programmes (institutions) | ✅ institution kind only (organisations: 403) | ❌ | ❌ |
| Apply to entity posts | ❌ | ✅ own applications, withdrawable | ❌ |
| Shortlist / reject received applications | ✅ own organisation only | ❌ | ❌ |
| Change verification status | ❌ | ❌ | ✅ approve / reject / suspend / reinstate |
| Invite or manage members, roles | ❌ not built (pending decision) | ❌ | ❌ |

## Security findings

| Finding | Status |
|---|---|
| **An organisation admin can change their sign-in email to any address**, including a free-mail one or another domain, through `POST /api/account/contact/send-code` (reachable from the individual `/settings` page or the API). That email is the proof of the organisation's work domain. | **Fixed.** Decision: an organisation or institution admin may only move their sign-in email to another address on the organisation's verified work domain; with no verified domain there is no safe destination, so the change is refused. Enforced in `src/account` (`assertWorkDomainChangeAllowed`) and covered by `src/account/account.service.spec.ts`. Individuals are unaffected. The settings page still offers no self-service change; the locked tile states the rule. |

## Pending decisions

| Item | Why it is pending |
|---|---|
| Team, invitations, roles | Decided direction: owner + admin may post; the role model (owner/admin/member) arrives with Phase 5. A full teams UI is still unbuilt. |
| Verification documents | Approved workflow is verification by work-email domain only (M2-5-02). |
| Organisation documents, logo upload | Logo upload is built (stored, never served until a scan reports clean) but today's `UnavailableMalwareScanner` means nothing is ever approved - the scanner is the remaining piece, alongside other documents staying blocked. |
| Sign-up type list (`incubator`, `industry_body`) | Decided: the web sign-up dropdown is left as-is; the two types remain API-only. |
| Notifications | In scope - in-app only, minimal; the scope is designed when its phase starts. |
| TC_COL_002 student and mentor counts | Students are not linked to their institution yet (TC_COL_001). |

## Tests

- Backend: `src/posts/posts.integration.spec.ts` - the Phase 3 organisation
  posting block: a draft created through `POST /api/posts/drafts` is typed to
  the organisation (never the admin), listed to it, invisible (404) to a
  second organisation's admin, edited only with the issued version (409 on a
  stale write), and published through `POST /api/posts/:postId/publish` with
  `charged: true` - the organisation's balance drops by one and the other
  organisation's is untouched. The published post carries a ledger row, so it
  is quarantined like the attachment fixture and never hard-deleted. Requires
  Postgres and Redis; skipped locally, runs in CI.
- Backend: `src/applications/applications.service.spec.ts` - 27 cases: the
  apply rule (entity post + published + individual), the applyBy cut-off,
  resume requirement, duplicate handling, the sent/received lists, withdrawal
  rules, status changes and audit; and the CI-only
  `src/applications/applications.http.spec.ts` - the full apply -> receive ->
  shortlist -> withdraw flow with a resume download.
- Backend: `src/organisation/org-dashboard.http.spec.ts` - exact counts against
  inserted rows, no data from a second organisation, deleted posts/comments
  excluded, activity filtering and order, institution support, every access rule.
- Backend: `src/academic/institution-academic.service.spec.ts` - 19 cases: the
  admin gate inputs, caps (50/200), 409 on a code clash, cross-institution
  404, department-deletion unlinks courses, department re-link rules.
- Backend: `src/logo/org-logo.service.spec.ts` and `src/logo/logo-policy.spec.ts` -
  18 cases: the upload gate (PNG/JPG by declared type and magic bytes, the
  2 MB cap, cross-account resolution), pending-forever while the scanner is
  unavailable, clean flips the page URL, infected refused and nothing stored,
  re-upload discards the old object, delete removes rows/objects/URL and
  audits.
- Backend: `src/logo/org-logo.http.spec.ts` - the full pipeline over HTTP with
  a programmable scanner: upload -> pending -> flip to clean on the next
  upload -> the public logo route serves it; individuals 403; the institution
  does not see the organisation's logo; delete then public 404. Requires
  Postgres and Redis; skipped locally, runs in CI.
- Backend: `src/academic/institution-academic.http.spec.ts` - the same flow
  over real HTTP with a second institution as the outsider, plus the public
  programmes list on the approved institution page. Requires Postgres and
  Redis; skipped locally, runs in CI.
- Backend: `src/account/account.service.spec.ts` - the work-domain gate: an
  organisation or institution admin may only move their sign-in email to another
  address on the verified work domain; refused off-domain, refused before the
  domain is verified, refused without an active admin membership; individuals
  and re-verifying the current address are unaffected.
- Backend: `src/post/drafts/posts-published.http.spec.ts` - own published posts
  only (organisation vs. the admin's personal posts, other accounts), drafts and
  deleted posts/comments excluded, order, exact engagement, paging and total,
  400 on a bad limit, 401.
- Backend: the dashboard spec covers `GET /api/org/verification` - full history in
  order, the first domain proof, reasons, internal entries hidden, another
  organisation's decisions never shown, institutions, access rules.
- Web: `src/app/org/dashboard/page.test.tsx` (overview),
  `src/app/org/profile/page.test.tsx`, `src/app/org/verification/page.test.tsx`,
  `src/components/org/OrgPostList.test.tsx` (My posts / Drafts: rows, paging,
  empty, retry, draft resume links, the Create post link, sign-in),
  `src/app/create/page.test.tsx` (the composer's organisation session: the org
  top bar once the credit check answers, Close / save-draft / publish all land
  in the org workspace; an institution session likewise),
  `src/app/org/feed/page.test.tsx` (Phase 2 feed; header Create post link),
  `src/app/org/settings/settings.test.tsx` (account:
  organisation fields, email locked with its reason, mobile still editable;
  security: password change through the shared card, disabled until the
  account is known, access and permissions) and
  `src/components/org/OrgWorkspace.test.tsx` (navigation: active page,
  pending items never links, collapsible groups, mobile toggle),
  `src/app/org/departments/page.test.tsx` and
  `src/app/org/courses/page.test.tsx` (institution CRUD: list, add with
  normalised fields, inline edit, two-step delete, empty/loading/error
  states, 403 for organisations),
  `src/components/app/ApplyButton.test.tsx` and
  `src/app/applications/page.test.tsx` and
  `src/app/org/applications/page.test.tsx` (the apply flow: applicable
  states, dialog, resume requirement, applied/withdrawn pills, two-step
  withdraw, grouped received list, shortlist/reject and load retry),
  `src/components/org/LogoCard.test.tsx` and `src/lib/api/logo.test.ts`
  (upload validation client-side, pending/clean/missing states, two-step
  remove, load retry, the 404-is-not-an-error status read) and
  `src/components/org/PublicOrgPage.test.tsx` (institution About tab lists
  the programmes grouped under departments; hidden when absent; header shows
  the logo when `logoUrl` is set, initials otherwise) and
  `src/app/org/settings/settings.test.tsx` (the account page renders the
  Page logo card).

Preview without a backend: `/org/dashboard?preview=1&filled=1` (also
`/org/profile?preview=1` and `/org/verification?preview=1`)
(`&kind=institution`, `&status=rejected`). Development builds only.
