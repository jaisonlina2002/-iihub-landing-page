## Prerequisites — Node.js Version Convention

- **Node.js v24 LTS** required: `>=24.0.0 <25.0.0`, npm `>=10.0.0`
- Pinned in `.nvmrc` (**24**)
- With [nvm](https://github.com/nvm-sh/nvm): run `nvm use` in the repo root
- Verify: `node -v` should print `v24.x`

## Local Setup for Teammates

1. Install Node 24 (see above), Docker (Postgres and Redis) and clone the repo.
2. Copy `.env.example` to `.env` in the repo root. Never commit `.env`.
3. Fill in the values the example leaves empty:
   - `JWT_SECRET` — any long random string:
     `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
   - `DATABASE_URL`, `REDIS_URL` — match your local Docker services.
   - **Zoho CPaaS (email OTP)** — there is no local mail sink, so sign-up and
     login codes only arrive if these are set:
     `CPASS_API_URL`, `CPASS_CLIENT_ID`, `CPASS_CLIENT_SECRET`,
     `CPASS_FROM_ADDRESS`, `CPASS_EMAIL_TEMPLATE_KEY`; keep
     `CPASS_SMS_ENABLED=false`.
     Ask the team lead for the values over a password manager or private
     message, or create your own API credentials in the CPaaS console
     (Agents → {Agent} → SMTP/API → API tab). Never paste them into chat
     channels, issues, PRs or `.env.example`.
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — optional; leave empty to turn
     Google sign-in off.
4. Test mailboxes: with `APP_ENV=development` and `TEST_EMAIL_DOMAINS=yopmail.com`
   an organisation can sign up with a throw-away address (e.g.
   `name@yopmail.com`) and read the code in its public inbox. Production
   ignores this setting.
5. Start the API (`backend`, port 4000) and the web app
   (`frontend/web`, port 3000) with `npm run dev`. Restart the API after any `.env`
   change. To use Docker instead, run `npm run dev:docker`: the backend starts as
   two containers from the same image - `core` (`APP_ROLE=http`, API on :4100)
   and `async` (`APP_ROLE=worker`, no host port). Background jobs, the search
   indexer and the backfill run only in `async`, as on staging.
6. Staging only: new individual, organisation and institution accounts get
   3 starter credits (`SIGNUP_CREDITS`). It is off locally unless you set `SIGNUP_CREDITS=3` in
   your `.env`.

## Git Workflow

### Testing your work: CI on the server, not your laptop

Laptops do not run the test suites. The I2HUB server does:

1. Write the code, commit, and push to your branch (`git push origin <your-branch>`).
2. On `development` and `milestone-*` branches, CI starts by itself.
   On any other branch, start it by hand: GitHub → **Actions** → **IIHub AEMS CI Pipeline** → **Run workflow** → pick your branch.
3. GitHub → **Actions** → **IIHub AEMS CI Pipeline** shows your run.
3. Read the result. Red: open the failed step, fix, push again. Green: go to the next task.

- It checks only what changed since your branch's last green run (a new branch: since the
  `development` it was cut from), so most runs take 1–3 minutes; a full run about 4–5.
- Runs of different people go first come, first served. If you push again while your
  previous run is still waiting, the waiting one is replaced by your newest push.
- Every run also checks for secrets in your changes and for vulnerable dependencies.
- A push that changes only docs, `*.md` files or server scripts starts no CI at all.
- To re-run or force everything: **Actions** → **IIHub AEMS CI Pipeline** → **Run workflow**,
  pick your branch under "Use workflow from", tick "Run every check" for a full run.
- Only commits that passed CI can be deployed to staging.


### Branching Strategy
- `main` — Production-ready code
- `development` — Integration branch
- `feature/*` — New features (e.g., `feature/sprint-1-login`)
- `bugfix/*` — Bug fixes (e.g., `bugfix/sprint-1-auth-error`)
- `hotfix/*` — Production fixes

### Branch Naming
- `feature/sprint-{N}-{description}`
- `bugfix/sprint-{N}-{description}`
- `hotfix/{description}`

### Commit Convention
Type(Scope): Description

| Type | Use |
|------|-----|
| feat | New feature |
| fix | Bug fix |
| docs | Documentation |
| style | Formatting |
| refactor | Code restructuring |
| test | Adding tests |
| chore | Maintenance |

### Pull Requests
- Require 1 approval
- CI checks must pass
- Squash merge for features
- Merge commit for hotfixes

## Coding Standards — Strict Security & Optimization

Binding for **all** code in this repo — human or AI contributor, effective 2026-10-09. No exceptions without an explicit, documented trade-off in the PR description.

### Security (non-negotiable)

1. **No secrets in code, config, or docs.** Secrets live only in gitignored `.env*`
   files; `.env.example` holds empty placeholders. Never paste a real value into
   source, tests, logs, commits, or chat. `git grep` before every commit.
2. **Validate everything at the boundary.** Every endpoint body/query/header goes
   through a class-validator DTO (NestJS) or schema validation. Whitelist, don't
   blacklist. Reject unknown properties.
3. **Deny by default.** Routes are `@Public()` only when intentionally open;
   every other route sits behind auth + rate-limit guards. RBAC checks are
   server-side on every privileged route — never trust the client.
4. **Generic auth errors.** Login/OTP failures return identical messages for
   unknown user vs wrong credential (no user enumeration). Never leak stack
   traces or SQL to clients; log details server-side only.
5. **Parameterized queries only** (Prisma/ODM APIs). No string-built SQL, no
   `eval`, no `child_process` with user input, no dynamic `require` of
   user-controlled paths.
6. **CORS is an explicit allow-list** — origins enumerated in env, never `*`,
   never credentials with wildcard.
7. **Secrets rotation + least privilege.** DB/app creds are per-environment;
   prod secrets never reused in dev. Container data ports bind `127.0.0.1`.
8. **Dependency hygiene.** `npm audit` before every milestone merge: 0 criticals
   in production dependency paths. No new dependency without checking bundle
   cost, maintenance status, and license. `--force`/major bumps require a
   dedicated change + full test run.
9. **Audit trail.** Privileged mutations (auth, roles, approvals) write to the
   append-only audit log — new state-changing endpoints must too.
10. **Tokens:** short-lived access (30m) + rotating refresh (7d), Bearer header
    transport, constant-time comparison for codes, lockout after N failed
    attempts with `Retry-After`.

### Optimization (non-negotiable)

1. **Select only what you use.** Prisma `select`/`include` of needed fields —
   never `findMany()` with full rows on hot paths. Pagination on every list
   endpoint (cap + cursor/offset).
2. **No N+1.** Query patterns looped per item get batched (`findMany` with
   `where: { id: { in } }`) or `include`.
3. **Hot reads go through Redis** with explicit TTLs; invalidation on write.
   No synchronous fs or blocking network calls inside request handlers.
4. **Index what you filter/sort on.** New columns used in `where`/`orderBy`
   ship with an index in the same migration.
5. **Fail fast, timeout everything.** External calls (CPaaS, OAuth, payment)
   have timeouts + bounded retries; circuit-break on repeated failure.
6. **Frontend:** server components by default, `'use client'` at leaf level,
   route-level `loading`/`error`, images through `next/image`, no giant
   client bundles, no fetch in render loops.
7. **Zero dead code.** No commented-out blocks, no unused imports/vars/exports
   (oxlint enforces), no speculative abstractions. Delete, don't comment.
8. **Idempotent, small commits.** Formatting via project config only — no
   drive-by reformatting of untouched lines.

### Gates before any commit (all must pass)

```
npx tsc --noEmit            # 0 errors   (backend)
npx oxlint                  # 0 warnings (backend)
npm run test                # 100% pass  (REDIS_HOST=localhost + REDIS_PASSWORD set)
npm audit --audit-level=high  # no new highs vs. documented residuals
```

CI policy: pipeline runs on `main` / `development` / `milestone*` only — a green
local run is required before pushing to a milestone branch.

### Documented accepted risks (update this list when resolved)

- `deepmerge-ts` / `mysql2` (transitive via prisma 7.x chain; mysql2 unused —
  Postgres only) — resolved by a planned Prisma major upgrade, post-Sprint-4.
- `braces` / `glob` (transitive via tailwind 3.x + eslint-config-next dev tooling)
  — resolved by Tailwind 4 / eslint-config-next 16 upgrade, post-demo.
- `next` 16.2.x advisory fixed in 16.4.0 — upgrade scheduled post-demo with a
  full regression run.

### Documentation

- [Engineering baseline](docs/engineering-baseline.md) — the scale envelope and the rules every change follows.
- [India privacy baseline](docs/legal/india-privacy-baseline.md) — the legal duties for features that touch personal data.
- [Deployment and rollback](docs/runbooks/deployment-rollback.md) — how staging is deployed and rolled back.
- The Sprint 1 to 3 and Milestone 1 summaries were removed from the tree; they are in git history.
