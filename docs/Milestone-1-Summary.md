# Milestone 1 — Foundation Summary (Sprint 1 + Sprint 2)

**Project:** IIHUB AEMS · **Module:** 1.2 Foundation · **Milestone:** MS-01 Foundation Completion
**Gateway to:** MS-02 Auth & Accounts Live
**Branch:** `milestone-1-foundation`
**Head Commit:** `51d69169`
**Document Date:** 2026-10-01 (updated after pulling 5 teammate commits)
**Status:** Completed & Ready for Review

> **Replaces** `docs/SPRINT_1_SUMMARY.md` (renamed and expanded to cover both sprints of MS-01).
> **Sources:** git history · live stack verification (2026-10-01) · `Milestone_1_Status.xlsx` · `Sprint_2_Task_Chain.xlsx`

---

## 1. Sprint Overview

MS-01 spans **two sprints**: Sprint 1 established the workspace baseline, Sprint 2 built and validated the containerized full stack.

| | Sprint 1 | Sprint 2 |
|---|---|---|
| **Title** | Foundation & Workspace Setup | Foundation Setup, Task Execution & Full Stack Validation |
| **Goal** | Repository, conventions, project scaffolding, environment rules | Containerization, data services, API integration, CI, live validation |
| **Tasks** | S1-01 … S1-11 (11) | S2-01 … S2-15 (15) |
| **Result** | **10 Completed · 1 Not Done** | **14 Completed · 1 In Progress** |

### Sprint 1 covered
- Environment and runtime conventions (Node.js v20 LTS pinned everywhere).
- Documentation architecture and repository hygiene standards.
- Frontend (Next.js 14) and backend (NestJS) project initialization.
- TypeScript configuration for both apps (strict mode).
- Environment configuration and `.env` security rules.
- Git workflow, commit conventions, PR/issue templates.
- Local setup validation.

### Sprint 2 covered
- Frontend and backend containerization.
- Database and infrastructure containerization (PostgreSQL, MongoDB, Redis, Typesense).
- Docker Compose environment setup.
- Next.js API integration using Axios.
- Backend health monitoring.
- Database connectivity and initial migrations.
- CI/CD pipeline configuration and CI checks.
- Full stack integration and operational validation.
- Foundation documentation and MS-01 review preparation.

---

## 2. System Environment & Versions

### 2.1 Frontend Layer — `apps/web`

| Area | Detail |
|---|---|
| Framework | Next.js `14.2.35` (App Router) |
| Core libraries | React `^18.0.0`, React-DOM `^18.0.0` |
| HTTP client | Axios `^1.20.0` |
| Styling & tooling | TailwindCSS `^3.4.1`, PostCSS `^8`, TypeScript `^5` |
| Code quality | ESLint `^8`, `eslint-config-next` `14.2.35`, Prettier `^3.9.8` |
| Health script | `apps/web/scripts/check-health.mjs` (`npm run check:health`) |
| Port mapping | `0.0.0.0:3001->3000/tcp` |
| Container / image | `iihub-web` / **`iihub-web:dev`** |

**Available scripts:** `npm run dev` · `npm run build` · `npm run check:health`
⚠️ **No `test` script exists** — tracked as gap `M2-4-06` (CI's frontend test step no-ops).

### 2.2 Backend Layer — `services/identity-access`

| Area | Detail |
|---|---|
| Framework | NestJS (`@nestjs/core` `^12.0.1`) |
| Runtime | Node.js 20.x · TypeScript (strict mode) |
| Database toolkit | Prisma ORM (`prisma` / `@prisma/client` `^7.10.0`) |
| Health monitoring | **Custom health service** — PostgreSQL, Redis, MongoDB checks + latency |
| Port mapping | **`0.0.0.0:4000->4000/tcp`** |
| Container | `iihub-identity-access` (image `iihub-identity-access:dev`) |
| Startup | `npm run start:dev` (hot reload) with `prestart:dev` → `prisma generate` |

> ⚠️ Correction: health checks are **not** implemented with `@nestjs/terminus` — that package is not installed. The checks are a custom `HealthService`.

### 2.3 Data & Infrastructure Layer

| Service | Purpose | Version | Port | Container |
|---|---|---|---|---|
| PostgreSQL | Relational database | `16-alpine` | `5432` | `iihub-postgres` |
| Redis | Cache, sessions, rate-limit counters | `7-alpine` | `6379` | `iihub-redis` |
| MongoDB | Document database | `7` | `27017` | `iihub-mongo` |
| Typesense | Full-text search | `28.0` (`typesense/typesense:28.0`) | `8108` | `iihub-typesense` |

### 2.4 Runtime Conventions (Sprint 1 baseline)

| Convention | Value |
|---|---|
| Node.js | v20 LTS — `.nvmrc` = `20`, `.node-version` = `20.18.0` |
| Root engines | `node >=20.0.0 <21.0.0`, `npm >=10.0.0` |
| Lint (backend) | `oxlint` (`--deny-warnings` in CI) — deviation from ESLint accepted |
| Lint (frontend) | ESLint via `next lint` |
| Containerization | Docker / Compose v24+ |

### 2.5 Service Endpoints

| Consumer | Variable | Value |
|---|---|---|
| Browser → backend | `NEXT_PUBLIC_API_URL` | `http://localhost:4000` |
| Next.js server (in Docker) → backend | `API_URL` | `http://identity-access:4000` |
| Backend origin allow-list | `CORS_ORIGINS` | `http://localhost:3001` ⚠️ *not yet forwarded by compose — see §7* |

---

## 3. Sprint Task Execution

### 3.1 Sprint 1 — Foundation Setup

| ID | Task | Owner | Status | Evidence |
|---|---|---|---|---|
| S1-01 | Create project repository | — | ✅ Completed | `.git` init `0f78a751`; structure `5cfb5eb8`/`e1ea0136`; remote `Indian-Innovators-Hub/IIHub_Project` |
| S1-02 | Define repository structure | — | ✅ Completed | `apps/` `services/` `docs/` `.github/` (`5cfb5eb8`); compose at root (`79589893`); PR + issue templates (`73d60bdb`); CI workflow (`1d29c7dc`) |
| S1-03 | Initialize frontend (Next.js 14) | Aravinth G; Aakash | ✅ Completed | `apps/web` scaffolded (`10dc75d6`, `60475a69`); `next 14.2.35` + `react 18`; dev server 200 on `:3001` |
| S1-04 | Initialize backend (NestJS) | Mohamed Sarjun; Aravinth G | ✅ Completed | `services/identity-access` (`ac32b2b3`, 2026-09-22); `@nestjs/core ^12.0.1`; `/health` 200 |
| S1-05 | Configure TypeScript (backend) | Mohamed Sarjun | ✅ Completed | Path aliases `@modules/@utils/@config` (`9d4b029c`); `strict: true` (`556c32ea`); verified `tsc --noEmit` 0, `oxlint` 0/0, Jest 2 suites / 3 tests pass |
| S1-06 | Configure TypeScript (frontend) | Aravinth G | ✅ Completed | `strict: true` + `@/* → ./src/*`; `.eslintrc.json` + `.prettierrc` (`2d6380be`); `tsc` 0 errors, `next lint` 0 warnings |
| S1-07 | Create environment configuration | — | ✅ Completed | `.env.example` at root (`db698757`) and `apps/web`; `.gitignore` blocks `.env*` (`e04966bb`); `.env.development` kept out of git |
| S1-08 | Establish Node.js version convention | — | ✅ Completed | `.nvmrc` = `20`, `.node-version` = `20.18.0` (`0cf0b869`); root engines; CI on Node 20; README prerequisites (`51d69169`) |
| S1-09 | Establish Git workflow | — | ✅ Completed | README workflow sections (`2d85a525`); PR + issue templates (`73d60bdb`); conventional commits in use |
| S1-10 | Create development setup documentation | **Aakash** | ❌ **Not Done** | `docs/DEVELOPMENT_SETUP.md` **never committed** (absent from full git history); root `README.md` is only 39 lines — *Prerequisites* (`51d69169`) + *Git Workflow* — still missing **7 of the 9 required sections** |
| S1-11 | Validate local setup | — | ✅ Completed | Live 2026-10-01: backend `/health` 200, frontend `:3001` 200, `/api/health` 200, 6/6 containers healthy, CI green |

> **Sprint 1 result: 10 Completed · 1 Not Done (S1-10).**
> ⚠️ **Correction to the previous `SPRINT_1_SUMMARY.md`:** it claimed *"Created `docs/DEVELOPMENT_SETUP.md`"*. That file **does not exist and never existed in git history**. The claim has been removed here. S1-10 remains open and is assigned to Aakash.

### 3.2 Sprint 2 — Foundation Setup, Task Execution & Full Stack Validation

| ID | Task | Owner | Dates | Status |
|---|---|---|---|---|
| S2-01 | Set up CI/CD pipeline | Aakash | 09-23 → 09-25 | ✅ Completed |
| S2-07 | Create Docker Compose — PostgreSQL | Sarjun | → 09-26 | ✅ Completed |
| S2-03 | Create Docker Compose — Backend | Aravinth | → 09-29 | ✅ Completed |
| S2-02 | Create Docker Compose — Frontend | Aakash | — | ✅ Completed |
| S2-08 | Create Docker Compose — MongoDB | Sarjun | — | ✅ Completed |
| S2-09 | Create Docker Compose — Redis | Sarjun | — | ✅ Completed |
| S2-10 | Create Docker Compose — Typesense | Sarjun | — | ✅ Completed |
| S2-12 | Create initial database migrations | Sarjun | 09-27 → 09-28 | ✅ Completed |
| S2-04 | Configure backend health checks | Aravinth | — | ✅ Completed |
| S2-11 | Configure database connections | Sarjun | — | ✅ Completed |
| S2-05 | Configure frontend API integration | Aakash | — | ✅ Completed |
| S2-15 | Configure CI checks | Aravinth + Aakash | — | ✅ Completed |
| S2-13 | Validate full stack | Aakash + Aravinth + Sarjun | 10-01 | ✅ Completed |
| S2-14 | Update documentation | Aakash | started 10-01 | 🔄 **In Progress** |
| S2-06 | MS-01 completion review | Aakash + Aravinth + Sarjun | — | 👁 **In Review** |

#### Work completed per task

| ID | Changes (with commit evidence) |
|---|---|
| **S2-01** | `.github/workflows/ci.yml` created with postgres/redis services (`1d29c7dc`); backend-ci + frontend-ci split into parallel jobs (`d78efc7c`); bin-permission + lockfile-cache fixes (`a6045f8b`, `ff4e5c41`); Jest ESM on Node 20 (`7d5b4d10`) |
| **S2-07** | `docker-compose.yml` created: postgres with auth, volume, healthcheck and `${POSTGRES_PASSWORD:?}` guard (`79589893`); images renamed `iihub-*` (`4aba833a`); `.env.example` template (`db698757`, `369105e8`) |
| **S2-03** | `identity-access` service added to compose (`a583c346`); hot reload on port **4000** (`99ec440a`); containers pinned to Node 20 (`9fb8aa94`); `prestart:dev` Prisma hook (`c4846f40`, 2026-10-01) |
| **S2-02** | `apps/web/Dockerfile` dev image (`6465bb7e`, `39998d6c`); frontend dev service in compose (`9fb8aa94`); web image tagged `dev` instead of `latest` (`d3e6b1ae`) |
| **S2-08** | `mongo` service with auth, named volume, healthcheck (`d699d4c3`); verified live `{"ok":1}` |
| **S2-09** | `redis` service with optional `requirepass`, `appendonly yes`, healthcheck (`25b53986`); verified live `PING → PONG` and set/get round-trip |
| **S2-10** | `typesense` service + `TYPESENSE_API_KEY` + healthcheck + volume (`71e27d78`); verified live `{"ok":true}` on `:8108` |
| **S2-12** | Prisma configured with PostgreSQL connection and pool sizing (`6230adb7`); migration `20260927194100_create_users_sessions_tables` (`95e51c05`); applied and verified (`SELECT 1 → 1`) |
| **S2-04** | Health controller with PostgreSQL + Redis + MongoDB checks (`a0888fd4`); typed mock so `tsc --noEmit` passes (`b95f4268`); live `/health` 200 with pg up, redis up, mongo up |
| **S2-11** | `docker-compose.yml` `DATABASE_URL` with `${POSTGRES_PASSWORD:?}` guard; Prisma datasource + pool sizing (`6230adb7`); verified live |
| **S2-05** | Server-side proxy `apps/web/src/app/api/health/route.ts` reaching `identity-access:4000` (`9349180f`); CORS + `API_URL` enabled (`60270c92`); dependency health widget in the UI (`b1ea5713`); live `/api/health` 200 |
| **S2-15** | `ci.yml` runs `oxlint --deny-warnings` + `npm test` + `npm run build` in 2 parallel jobs; Jest ESM + tsconfig/jest-type fixes (`bde76b0b`, `258d1984`, `309493b1`); local re-run 2026-10-01: backend `oxlint` 0/0 + `tsc` 0, web `next lint` 0 + `tsc` 0 |
| **S2-13** | 11/11 live checks on 2026-10-01 — see §6 |
| **S2-14** | MS-01 handover documentation (this document) — **in progress** |
| **S2-06** | `MS-01_Completion_Review.md`: 14/15 tasks accepted with commit-hash evidence; open items handed to MS-02; sign-off block — Sarjun accepted, Aakash pending with S2-14, Aravinth pending countersign |

---

## 4. Detailed Work Breakdown by Member

### 4.1 Aakash — Frontend & Pipeline Lead

**Responsibilities:** CI/CD pipeline, frontend Docker configuration, Next.js API integration, Axios client, frontend environment configuration, CI validation, sprint documentation.

| Sprint 1 | Sprint 2 |
|---|---|
| S1-03 Initialize frontend (co) | S2-01 Set up CI/CD pipeline |
| | S2-02 Docker Compose — Frontend |
| | S2-05 Frontend API integration |
| | S2-15 Configure CI checks (co) |
| | S2-13 Validate full stack (co) |
| | **S2-14 Update documentation — in progress** |
| | S2-06 MS-01 review (co) |
| | **S1-10 Development setup docs — NOT DONE (open)** |

### 4.2 Aravinth — Backend & Microservices Lead

**Responsibilities:** Backend Docker configuration, NestJS service setup, backend health monitoring, database health validation, backend CI checks.

| Sprint 1 | Sprint 2 |
|---|---|
| S1-03 Initialize frontend (co) | S2-03 Docker Compose — Backend |
| S1-04 Initialize backend (co) | S2-04 Backend health checks |
| S1-06 TypeScript — frontend | S2-15 Configure CI checks (co) |
| | S2-13 Validate full stack (co) |
| | S2-06 MS-01 review (co) |

### 4.3 Sarjun — Infrastructure & Database Lead

**Responsibilities:** Docker Compose infrastructure, PostgreSQL/MongoDB/Redis/Typesense setup, migrations, database connectivity, infrastructure documentation.

| Sprint 1 | Sprint 2 |
|---|---|
| S1-04 Initialize backend (co) | S2-07 Compose — PostgreSQL |
| S1-05 TypeScript — backend | S2-08 Compose — MongoDB |
| | S2-09 Compose — Redis |
| | S2-10 Compose — Typesense |
| | S2-12 Initial database migrations |
| | S2-11 Database connections |
| | S2-13 Validate full stack (co) |
| | S2-06 MS-01 review (co) |

---

## 5. Key Code & Configuration Changes

### 5.1 Frontend API integration

Axios is the frontend HTTP client.

| Item | Path |
|---|---|
| API client | `apps/web/src/lib/api/client.ts` |
| Health typing + helpers | `apps/web/src/lib/api/health.ts` |
| Server-side proxy | `apps/web/src/app/api/health/route.ts` |
| Health widget | `apps/web/src/components/health-status.tsx` |
| Health check script | `apps/web/scripts/check-health.mjs` |
| Frontend page | `apps/web/src/app/page.tsx` |

Configuration: `NEXT_PUBLIC_API_URL` for browser calls, `API_URL` for the in-container proxy, centralised `ApiError` + response interceptor.

> ⚠️ Correction: the API client lives at `src/lib/api/client.ts`, **not** `src/lib/api-client.ts`.

### 5.2 Backend health monitoring

`GET /health` reports per-service state and latency.

```json
{"service":"identity-access","status":"ok",
 "checks":{"postgresql":{"status":"up","latencyMs":9},
           "redis":{"status":"up","latencyMs":10},
           "mongodb":{"status":"up","latencyMs":9}}}
```

Returns **200** when all three are `up`, otherwise **503** `degraded`.

### 5.3 Docker & Compose

- Single root `docker-compose.yml` with `postgres`, `mongo`, `redis`, `typesense`, `identity-access`, `web`.
- Named volumes for data and `node_modules` (`api_node_modules`, `web_node_modules`).
- Healthchecks on every service; `web` waits for `postgres` to be healthy.
- Bind mount `./services/identity-access:/app` for hot reload.

### 5.4 Prisma generation (Fix B — `c4846f40`)

```json
"postinstall": "prisma generate",
"prestart:dev": "prisma generate",
```

**Problem:** `src/generated/` is gitignored, so a fresh clone or pull has no Prisma client and Nest fails with `TS2307: Cannot find module '../generated/prisma/client'` — the app never boots. Docker makes it worse because `/app/src` is bind-mounted over the image.

**Fix:** npm runs `prestart:dev` before `start:dev`, so the client is rebuilt automatically in the container and on any host.

**Verified:** deleted `src/generated`, restarted the container, client regenerated in **120 ms**, `/health` returned **200**.

### 5.5 Repository hygiene & build cleanup

| Commit | Change |
|---|---|
| `1491a63c` | Updated `.gitignore`; `dist/`, source maps and generated files no longer tracked; added rules for local module caches; removed already-tracked build artifacts |
| `e04966bb` | `.env.development` added to `.gitignore` — local values never enter git (S1-07) |
| `5aadb7b3` | **Removed 19 empty/boilerplate READMEs** — only the root `README.md` remains |

---

## 6. Full Stack Verification

**Task:** S2-13 — Validate Full Stack · **Verified:** 2026-10-01 · **Result: 11/11 PASS**

### 6.1 Service status (live)

```text
NAME                    STATUS          PORTS
iihub-web               Up (healthy)    0.0.0.0:3001->3000/tcp
iihub-identity-access   Up (healthy)    0.0.0.0:4000->4000/tcp
iihub-postgres          Up (healthy)    0.0.0.0:5432->5432/tcp
iihub-mongo             Up (healthy)    0.0.0.0:27017->27017/tcp
iihub-redis             Up (healthy)    0.0.0.0:6379->6379/tcp
iihub-typesense         Up (healthy)    0.0.0.0:8108->8108/tcp
```
**6/6 containers healthy.**

### 6.2 Check results

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Git synced with team | ✅ | `0 ahead / 0 behind`, clean tree |
| 2 | Pull safe, no conflicts | ✅ | `Already up to date` exit 0 |
| 3 | Containers | ✅ | 6/6 healthy |
| 4 | Backend health | ✅ | `curl http://localhost:4000/health` → **HTTP 200** |
| 5 | Frontend proxy | ✅ | `GET /api/health` → **HTTP 200**, target `identity-access:4000` |
| 6 | PostgreSQL | ✅ | `psql -c "SELECT 1"` → `1` |
| 7 | Redis cache (write + read) | ✅ | `set` → `OK`, `get` → returned value |
| 8 | MongoDB | ✅ | `{"ok":1}` |
| 9 | Typesense | ✅ | `{"ok":true}` HTTP 200 on `:8108` |
| 10 | Fix B present in shared repo | ✅ | `"prestart:dev": "prisma generate"` in `HEAD` |
| 11 | Frontend in browser | ✅ | Both probes **Connected** (92 ms direct / 322 ms proxy), **0 console errors, 0 warnings** |

### 6.3 Frontend verification

**URL:** `http://localhost:3001`

- Application loaded successfully (Next.js 14.2.35).
- **Direct connection (Axios)** → `GET http://localhost:4000/health` → Connected.
- **Proxy connection (Fetch)** → `GET /api/health` → Connected.
- Live dependency status displayed: `postgresql up · redis up · mongodb up`.
- **No runtime console errors.**

### 6.4 CI validation

- Backend: `oxlint` 0/0, `tsc --noEmit` 0 errors, Jest passing.
- Frontend: `next lint` 0 warnings, `tsc --noEmit` 0 errors, production build succeeds.
- ⚠️ Frontend `npm test` no-ops (no script) — `M2-4-06`.

### 6.5 Post-pull re-verification (2026-10-01)

After pulling the 5 teammate commits (`51d69169`, `e04966bb`, `556c32ea`, `5aadb7b3`, `d3e6b1ae`) the code gates were re-run on `C:\Aakash\iihub-aems`:

| Gate | Command | Result |
|---|---|---|
| Dependencies | `npm ci --no-audit --no-fund` | ✅ exit 0 — 652 packages, `postinstall` regenerated Prisma client in 54 ms |
| Backend typecheck | `tsc --noEmit` with the new **`strict: true`** | ✅ **exit 0** |
| Backend lint | `oxlint src/ test/` | ✅ 0 warnings, 0 errors (11 files, 96 rules) |
| Backend tests | `jest` | ✅ 2 suites passed, 3 tests passed |
| Frontend typecheck | `tsc --noEmit` | ✅ exit 0 |

**Conclusion:** `556c32ea` (strict mode) does not break the build — all CI gates pass.

> ⚠️ **Live container re-check pending:** the Docker engine was not running on this machine at the time of the pull, so §6.1–6.3 were verified **earlier the same day** (before these 5 commits). Those commits touch only `.gitignore`, `tsconfig`, `docker-compose.yml` image tag and READMEs — no runtime code. Re-run `docker compose up -d --build` + the 11 checks when Docker is available.

---

## 7. Milestone Completion Status

### 7.1 Sprint totals

| Sprint | Completed | Not done / in progress |
|---|---|---|
| Sprint 1 | **10 / 11** | S1-10 (development setup docs) — Aakash |
| Sprint 2 | **14 / 15** | S2-14 (documentation) — Aakash, in progress |
| **MS-01 total** | **24 / 26** | S1-10, S2-14 |

### 7.2 Completed areas

Frontend containerization · Backend containerization · PostgreSQL · MongoDB · Redis · Typesense · Database migrations · Database connectivity · Axios API integration · Backend health checks · CI/CD pipeline · CI validation · Full stack verification · Sprint documentation.

### 7.3 MS-01 review status

**In Review** — `MS-01_Completion_Review.md` accepted 14/15 Sprint 2 tasks with commit-hash evidence.

- ✅ Sarjun — accepted
- ⏳ Aakash — pending with S2-14
- ⏳ Aravinth — pending countersign

### 7.4 Corrections applied in this document

| # | Previous claim | Corrected to |
|---|---|---|
| 1 | Backend port `3000->3000`, `curl localhost:3000/health` | **`4000->4000`**, `/health` on **port 4000** (commit `99ec440a`) |
| 2 | API client at `apps/web/src/lib/api-client.ts` | **`apps/web/src/lib/api/client.ts`** |
| 3 | Health checks via `@nestjs/terminus` | Package **not installed** — custom `HealthService` |
| 4 | `SPRINT_1_SUMMARY.md`: "Created `docs/DEVELOPMENT_SETUP.md`" | **File never existed** — S1-10 is **Not Done** |
| 5 | Head commit `1491a63c` | **`51d69169`** — includes Fix B (`c4846f40`) + 5 teammate commits |
| 6 | Health latency "PG 4 / Redis 5 / Mongo 5 ms" | Live 2026-10-01: **PG 9 / Redis 10 / Mongo 9 ms** |
| 7 | Typesense version `26.0` | **`typesense/typesense:28.0`** (verified in `docker-compose.yml:64`) |
| 8 | Web image `iihub-web:latest` | **`iihub-web:dev`** (`d3e6b1ae`) |

### 7.5 Known gaps handed to MS-02

| Ref | Gap | Owner |
|---|---|---|
| `M2-4-06` | `apps/web` has no `test` script — CI frontend test step no-ops | any |
| `M2-3-02` | `CORS_ORIGINS` not forwarded by compose; `API_URL` missing from `.env.example` | any |
| `M2-3-04` | Pull ritual (`git pull` → `npm install` → `docker compose up -d --build`) undocumented | any |
| S1-10 | `docs/DEVELOPMENT_SETUP.md` / 9-section README never written | Aakash |
| — | GitHub branch-protection rules not verifiable locally (no `gh` CLI) | repo admin |

### 7.6 Next

1. Aakash completes **S2-14** (this document) and countersigns.
2. Aravinth countersigns `MS-01_Completion_Review.md`.
3. **MS-01 closes → MS-02 Core Auth & OTP begins.**
