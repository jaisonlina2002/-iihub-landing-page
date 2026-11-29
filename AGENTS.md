# AGENTS.md — how to work in this repo

## Standing scale requirement

**Build for more than 1 lakh (100,000+) users.** This is not a future milestone;
it is the assumption behind every change. Before writing code, ask what the
query, endpoint or job does at 100k users, 3k concurrent sessions, 1M posts and
5M engagement rows.

Full envelope, evidence and gap list: **`docs/engineering-baseline.md`.** Read it
before touching the feed, posts, credits, uploads, auth or anything that lists
rows.

Non-negotiable consequences:

1. **Bounded reads.** Every list route has a hard `limit` cap and a stable total
   order. Keyset pagination for time-ordered lists, never `OFFSET` on hot paths.
2. **New query ⇒ index in the same migration.** Include the `WHERE`/`ORDER BY`
   columns; prefer partial/composite indexes.
3. **No `count(*)` on a hot path.** Cache it or drop it.
4. **No third-party call in a user-facing request.** Email, SMS, malware scans,
   webhooks-out and exports go through a queue.
5. **No bytes on local disk.** Uploads go to object storage behind a CDN; the
   local implementation is dev-only.
6. **Money paths are transactional and idempotent** — lock, ledger insert and
   balance update in one transaction; a replay returns the first result.
7. **Rate-limit buckets are per-user for authenticated routes**, per-IP only for
   anonymous ones. A college campus is one IP.
8. **Security defaults are financial-grade**: no token in JS-reachable storage,
   short-lived access tokens, server-side revocation, HSTS/CSP on every host.

Claiming something scales requires `EXPLAIN (ANALYZE, BUFFERS)` on ≥ 1M seeded
rows, or an explicit note that it was not measured.

## Standing legal requirement (India)

**Every feature that touches personal data follows Indian law**: the Digital
Personal Data Protection Act 2023 and Rules 2025, the IT Act 2000 / SPDI Rules
2011 until they are replaced, and the IT Rules 2021 for a social platform. The
research, the duty-by-duty status and the gap list are in
**`docs/legal/india-privacy-baseline.md`** (engineering guidance, not legal
advice; have counsel confirm it).

Before building, answer the nine questions in that file's "Rules for every
feature" in the pull request. In short:

1. **Consent is explicit, specific and optional**, off by default, one switch per
   purpose, withdrawable in one step from the same place.
2. **Use only the data the feature needs**, and for another person's data only
   what they made public; never data from a private profile.
3. **Children (under 18)**: no tracking, behavioural profiling or targeted
   advertising; do not profile people whose age is unknown.
4. **Every table has a retention rule**, and account deletion must reach it.
5. **Any vendor that receives personal data is a processor** with a contract;
   record where the data goes.
6. **Consent changes and other state changes write an `audit_log` row.**
7. **Say it in plain words at the point of choice**, with a link to the privacy
   notice.

## Repo conventions

- Backend: `backend` (NestJS + Prisma + Redis). Web:
  `frontend/web` (Next.js); `frontend/shared` (code for web and the phone app);
  `frontend/mobile` (phone app, later). Servers: `infra/` (compose, proxy, gateway, server
  scripts). Containers: proxy, gateway, web, core (role `http`), async (role
  `worker`), processor, clamav, postgres, mongo, redis; content and search later.
  One backend image; `APP_ROLE` (`backend/libs/common/app-role.ts`) picks the
  role, and every background worker must check `runsBackgroundWork()`.
- Every folder people navigate into has a `README.md`: what the folder is for
  and what is inside. Update it when you add, move or remove files; CI
  (`scripts/check-readmes.mjs`) fails if one is missing.
- Tests need `NODE_OPTIONS=--experimental-vm-modules` for the backend.
- **Local vs CI tests:** run locally what the laptop can handle (7.7 GB RAM), then
  push to the self-hosted CI for the rest.
  - **Local, one at a time, each with a timeout:** lint (`npx oxlint`, `next lint` /
    `npx eslint`), `node scripts/check-readmes.mjs`, `npx tsc --noEmit` (backend, then
    web; `NODE_OPTIONS=--max-old-space-size=3072`), database-free unit specs one file
    per run (`JEST_WORKERS=1`, `--runInBand`), and the frontend test files for what you
    changed. Never two heavy commands at once; never the whole suite.
  - **CI only** (self-hosted runner, label `i2hub`, `.github/workflows/ci.yml`):
    database-backed and integration suites, full suites, builds, Docker images and
    Playwright. Pushes to `development` / `milestone-*` start it; for any other branch
    run it with `gh workflow run ci.yml --ref <branch>` (add `-f full=true` for
    everything). CI runs lint and the type checks first and skips that part's tests
    and build when they fail.
  - Report each check as passed only where it actually ran (local or CI run link).
- Web gates on CI: `npx tsc --noEmit`, `npx jest`, `next lint`. Locally: lint,
  `tsc --noEmit` and the test files for what changed.
- Money and post-visibility rules each live in **one** function — change them
  there, not at call sites.
- Never commit or push without an explicit go-ahead. No AI attribution in commit
  messages.
