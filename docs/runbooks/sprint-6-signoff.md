# Sprint 6 — notification module verification record

| | |
| --- | --- |
| Sprint | Sprint 6 (6–20 Nov 2026), notifications, connections, alerts, login activity |
| Environment | Staging API `https://api-staging.i2hub.in`, web `https://staging.i2hub.in` |
| Runner | I2HUB self-hosted runner (no GitHub minutes, no local test runs) |
| Date of this record | 25 Nov 2026 |

## Gates run on the self-hosted runner

| Gate | Run | Result |
| --- | --- | --- |
| Full backend suite, **1 worker** | `45469997801` | **Success** — 164 suites passed (2 skipped), 2182 tests passed (3 skipped), E2E 1 passed |
| Playwright smoke on staging | `45472767313` | **Success** — 2 passed: public pages; signed-in login → `/feed`, bell, notifications, network, search, settings |

The full CI run also passed the frontend component suites (154 suites / 1483 tests), frontend build and gateway checks. An earlier full run failed only on a gitleaks false positive in `docs/deployment-rollback.md`; that example tag was replaced and the rerun is green.

## Live staging checks

Test accounts used: `credit-smoke@iihub.test` (A), `sprint6check.iihub@iihub.test` (B), `giriatkinson62@gmail.com` (C). Passwords were reset on staging only for these seeded test accounts; nothing was committed.

| Case | Live result | Evidence |
| --- | --- | --- |
| TC_NOTIF_001 — unread count on request | **Pass** | A → C connection request 201; C unread count rose to 3 and latest notification is `connection_request` |
| TC_NOTIF_002 — own rows, cursor paging | **Pass (automated)**; live list returned only A's `userId` rows with `nextCursor` | `/api/notifications?limit=2` |
| TC_NOTIF_003 — mark all read | **Pass** | `POST /notifications/mark-all-read` → 201, A unread 0; `audit_log` has `notification_mark_all_read` |
| TC_NOTIF_004 — WebSocket within 1 s | **Pass** | Real socket as C, event `notification:new` **257 ms** after A's request; no disconnect |
| TC_NOTIF_005 — accept / decline | **Pass** | Accept → 200 and `state: connected`; after remove + new request, decline → 200 and `state: none` with a 30-day `retryAfter` |
| TC_NOTIF_006 — block hides both ways | **Pass** | B blocks A → A requests B 404; B requests A 409 "Unblock this person"; A absent from B's suggestions and search; unblock 200 |
| TC_NOTIF_007 — duplicate request | **Pass** | Second request → 409 "This request was declined recently" |
| TC_NOTIF_008 — self connect | **Pass** | 400 "You cannot connect with yourself", no row |
| TC_NOTIF_009 — channel off silences | **Pass** | A `inApp:false` → B's request 201 but A unread stayed 0; `audit_log` has `notification_pref_change` |
| TC_NOTIF_010 — burst limit | **Pass** | 12 concurrent requests produced 429 responses with `Retry-After`; note the implemented limit is 10/second per person, not the sheet's older "3 per minute" wording |
| TC_NOTIF_011/012 — custom alert + digest | **Pass (live)** | Alert "Hackathons in Chennai" created with `email:true`; C published a matching hackathon with venue Chennai; alert history shows the match. Digest e-mail verified in `email_outbox`: rendered HTML with inline images and an unsubscribe link, queued and sent |
| TC_NOTIF_013–019 — alerts, preferences, email unit paths | **Pass (automated)** | Included in the 2182-test run |

## Still required before the sheet can say "Completed"

The following are human gates and cannot be signed off by the developer:

1. **Peer review**: a second developer must approve the PRs for the notification tasks; this cannot be self-signed.
2. **PM approval** of the reworded cases `002, 005–008, 010` and restated `011, 012`.
3. **Demo + sign-off** by the sprint lead / Product, with named owners for any deferral (notably `M2-6-05C`: NDA, mentoring, groups, announcements and hackathon-reminder writers have no feature to write from yet).

Nothing in this record changes application code; it is staging verification evidence only.
