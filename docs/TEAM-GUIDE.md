# I2HUB: team guide (21 Nov 2026)

What changed in the last weeks, how the project is laid out now, and what to do
before you add your work.

## 1. What has been done

**Server and deploys**
- Staging moved from the Google Cloud VM to a **Hostinger VPS** (Ubuntu 24.04).
  The old VM is still running until it is retired.
- **CI runs on our own runner** on that server (GitHub Actions label `i2hub`).
  It gets a fixed 40 GB area and is cleaned after every run.
- **Deploy:** GitHub → Actions → **Deploy to Staging** → branch `development` →
  type `deploy`. The server keeps the last 5 images, so a rollback is one
  deploy of an older commit (`docs/runbooks/deployment-rollback.md`).
- **Email alerts** every 5 minutes for disk, containers, the virus scanner, the
  site and memory. They go to `iihub.admin@gmail.com`.

**Containers on staging (9)**

| Container | What it does |
|---|---|
| proxy (Caddy) | HTTPS for the site, the API and the media hosts |
| gateway (APISIX) | API routes, size limits, health checks, request IDs |
| web | The website (Next.js) |
| core | The backend API (`APP_ROLE=http`) |
| async | The same backend image running background work (`APP_ROLE=worker`): email, alerts, image scans, fan-out |
| processor | Decodes images in a sandbox (no database, no internet) |
| postgres, mongo, redis | Databases; their data is in `/srv/i2hub/data`, outside the containers |

The virus scanner (ClamAV) is installed on the server itself, not in a
container. Uploaded files are stored on their own 50 GB media disk at
`/srv/media`.

**Repository restructure.** Files moved; the history is kept with `git mv`.

| Before | Now |
|---|---|
| backend modules | `backend/apps/<service>`: identity, profile, organization, relationship, post, feed, notification, media, admin, search (wallet, payment and messaging are placeholders). `apps/platform` wires them together for now |
| backend shared code | `backend/libs/`: database, cache, audit, rate-limit, mail, storage, common |
| Prisma schema + migrations | `database/postgres/baseline/` (schema.prisma + migrations). Notes on Mongo, Redis and search are in `database/` |
| who owns which table | `database/ownership.md` |
| `frontend/src/components`, `lib`, `hooks` | `frontend/src/features/<service>/` (components/, api/, logic), which matches the backend service names. Code used by 3 or more features is in `frontend/src/shared/` (ui, layout, api-client, session, hooks, utils, validation, pdf) |
| `frontend/src/app` | **unchanged** (the pages and URLs) |
| compose, proxy, server scripts | `infra/compose`, `infra/proxy`, `infra/gateway`, `infra/server` |

**Every folder has a `README.md`** saying what it is for. CI fails if one is
missing.

## 2. Before you add your work

1. **Start from the latest `development`.**
   `git fetch origin && git switch development && git pull`
2. **Old branches need a rebase.** Branches cut before 21 Nov (the `feature/S3-*`
   to `S6-*` branches) use the old paths. Rebase onto `development`:
   `git rebase origin/development`. Git follows most renames on its own. Where
   it doesn't, put your change in the file's new place (use the tables above or
   the folder READMEs). Do **not** re-create the old folders.
3. **New code goes in the right service.** A backend feature belongs in
   `backend/apps/<service>`, the frontend part in
   `frontend/src/features/<same service>`. Only code that 3 or more services
   use goes in `libs/` or `shared/`. If you add a folder, add a `README.md` in
   it.
4. **Imports:** the frontend uses `@/features/...` and `@/shared/...`.
5. **Database changes:** add a migration under
   `database/postgres/baseline/migrations`. Every new query gets its index in
   the same migration.
6. **Background work** (jobs, timers, queue consumers) must check
   `runsBackgroundWork()` (`backend/libs/common/app-role.ts`), so that it runs
   only in `async`. A test checks this.

## 3. How to get it merged

1. Push to a branch: `feature/sprint-{N}-{description}` or `bugfix/...`.
2. Open a pull request into **`development`**, never into `main` or
   `milestone-2`.
3. CI must be green: backend tests and lint, frontend tests and build, gateway
   checks, and the README check. The auth module must keep at least 90%
   coverage.
4. Get one approval, then squash-merge. After that, deploy to staging and check
   the change there.

Locally:
- Backend tests need `NODE_OPTIONS=--experimental-vm-modules`.
- Web checks: `npx tsc --noEmit`, `npx jest`, `next lint`.
- On a machine with little memory, run one test file at a time.

## 4. Rules everyone follows

These are the rules in `AGENTS.md` and the root `README.md`. Read both.

- **Scale:** build for 100,000+ users.
  - Every list has a limit and keyset pagination; no `OFFSET` on hot paths.
  - No `count(*)` on hot paths.
  - No third-party call (email, SMS, scans) inside a user's request; use a
    queue.
  - Nothing is stored on local disk.
  - See `docs/engineering-baseline.md`.
- **Privacy law (India, DPDP Act 2023):**
  - Consent is off by default, with one switch per purpose.
  - Collect only the data the feature needs.
  - No profiling of anyone under 18.
  - Every table has a retention rule.
  - State changes write an `audit_log` row.
  - Answer the questions in `docs/legal/india-privacy-baseline.md` in your pull
    request.
- **Secrets:** never in code, docs, commits or chat. They live only in `.env`
  files. Ask the team lead for values over a private channel.
- **Money and post-visibility rules** each live in one function. Change them
  there, not at the call sites.

## 5. Open items you should know about

- `milestone-2` has 3 commits that are **not in `development`** yet: post
  pictures (up to 5 per post) and the media-config fix. They will be brought
  over. Don't build on that code from `milestone-2` directly.
- `feature/S6-org-profile` (2 commits) and `feature/S5-org-dashboard-update`
  (1 commit) are not in `development`. Their owners must rebase them as in
  step 2.
- **Splitting the backend into separate services (step 5)** is planned but not
  started. Today it is still one program sharing one database, and
  `database/ownership.md` lists every place one service reads another service's
  tables. Don't add new cross-service table access. Call the owning service
  instead.
- Planned: NATS for events between services, nightly off-server backups, and a
  growable data disk for the databases.

## 6. Where to read more

| Topic | File |
|---|---|
| Target system design | `docs/architecture/system-design.md` |
| Final folder structure | `docs/architecture/final-repository-structure.md` |
| Gateway routes and limits | `infra/gateway/README.md` |
| Server, accounts, `i2hub` tool | `infra/server/README.md` |
| Deploy and rollback | `docs/runbooks/deployment-rollback.md` |
| API contracts | `docs/api/` |
