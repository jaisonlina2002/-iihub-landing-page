Milestone 1 — Foundation Summary (Sprint 1 + Sprint 2)

Project: IIHUB AEMS (Module 1.2 — Foundation)
Milestone: MS-01 Foundation Completion
Gateway to: MS-02 Auth & Accounts Live
Date: 2026-10-01
Branch: milestone-1-foundation
Head Commit: b26e505f
Status: Completed and ready for review

---

1. Sprint Overview

MS-01 spans two sprints. Sprint 1 established the workspace baseline. Sprint 2 built and validated the containerized full stack.

Sprint 1 — Foundation and Workspace Setup

* Repository, conventions, project scaffolding and environment rules.
* Frontend (Next.js 14) and backend (NestJS) project initialization.
* TypeScript configuration for both applications.
* Environment configuration and .env security rules.
* Git workflow, commit conventions, PR and issue templates.
* Local setup validation.
* Result: 10 completed out of 11 tasks. S1-10 is not done.

Sprint 2 — Foundation Setup, Task Execution and Full Stack Validation

* Frontend and backend containerization.
* Database and infrastructure containerization.
* Docker Compose environment setup.
* Next.js API integration using Axios.
* Backend health monitoring.
* Database connectivity and initial migrations.
* CI/CD pipeline configuration and CI checks.
* Full stack integration and operational validation.
* Foundation documentation and MS-01 review preparation.
* Result: 14 completed out of 15 tasks. S2-14 is in progress.

---

2. System Environment and Versions

2.1 Frontend Layer — apps/web

Framework: Next.js 14.2.35 (App Router)

Core libraries:
* React ^18.0.0
* React-DOM ^18.0.0

HTTP client:
* Axios ^1.20.0

Styling and tooling:
* TailwindCSS ^3.4.1
* PostCSS ^8
* TypeScript ^5

Code quality:
* ESLint ^8
* eslint-config-next 14.2.35
* Prettier ^3.9.8

Available scripts:
* npm run dev — local development
* npm run build — production build
* npm run check:health — backend health verification
* npm test — not configured. Tracked as gap M2-4-06.

Health script: apps/web/scripts/check-health.mjs
Port mapping: 0.0.0.0:3001->3000/tcp
Container: iihub-web
Image: iihub-web:dev

2.2 Backend Layer — services/identity-access

Framework: NestJS (@nestjs/core ^12.0.1)
Runtime: Node.js 20.x, TypeScript with strict mode
Database toolkit: Prisma ORM (prisma and @prisma/client ^7.10.0)

Health monitoring is a custom HealthService, not @nestjs/terminus. That package is not installed. The service reports:
* PostgreSQL connectivity and latency
* Redis connectivity and latency
* MongoDB connectivity and latency

Port mapping: 0.0.0.0:4000->4000/tcp
Container: iihub-identity-access
Image: iihub-identity-access:dev
Startup: npm run start:dev, with prestart:dev running prisma generate first

2.3 Data and Infrastructure Layer

PostgreSQL
* Purpose: relational database
* Version: 16-alpine
* Port: 5432
* Container: iihub-postgres

Redis
* Purpose: in-memory cache and session store
* Version: 7-alpine
* Port: 6379
* Container: iihub-redis

MongoDB
* Purpose: document database
* Version: 7
* Port: 27017
* Container: iihub-mongo

Typesense
* Purpose: full-text search
* Version: 28.0 (typesense/typesense:28.0)
* Port: 8108
* Container: iihub-typesense

2.4 Runtime Conventions

* Node.js v20 LTS pinned in .nvmrc (20) and .node-version (20.18.0)
* Root package.json engines: node >=20.0.0 <21.0.0, npm >=10.0.0
* Backend lint: oxlint with --deny-warnings in CI
* Frontend lint: ESLint through next lint
* Containerization: Docker and Compose v24 or newer

2.5 Service Endpoints

* Browser to backend: NEXT_PUBLIC_API_URL = http://localhost:4000
* Next.js server inside Docker to backend: API_URL = http://identity-access:4000
* Backend origin allow-list: CORS_ORIGINS = http://localhost:3001

The third value is defined in .env but docker-compose.yml does not forward it to the backend container, so the allow-list is currently inactive. This is tracked as M2-3-02.

---

3. Sprint Task Execution

3.1 Sprint 1 — Foundation Setup

S1-01 — Create project repository
Owner: not assigned
Status: Completed
Evidence: .git initialized in 0f78a751, structure commits 5cfb5eb8 and e1ea0136, remote Indian-Innovators-Hub/IIHub_Project created with main, development and feature branches.

S1-02 — Define repository structure
Owner: not assigned
Status: Completed
Evidence: apps, services, docs and .github created in 5cfb5eb8; docker-compose.yml at root in 79589893; PR and issue templates in 73d60bdb; CI workflow in 1d29c7dc.

S1-03 — Initialize frontend project (Next.js 14)
Owner: Aravinth G, Aakash
Status: Completed
Evidence: apps/web scaffolded in 10dc75d6 and 60475a69; next 14.2.35 and react 18 in package.json; dev server returns 200 on port 3001.

S1-04 — Initialize backend project (NestJS)
Owner: Mohamed Sarjun, Aravinth G
Status: Completed
Evidence: services/identity-access initialized in ac32b2b3 on 2026-09-22; @nestjs/core ^12.0.1; health controller added; /health returns 200.

S1-05 — Configure TypeScript (backend)
Owner: Mohamed Sarjun
Status: Completed
Evidence: path aliases @modules, @utils and @config in 9d4b029c; strict mode enabled in 556c32ea on 2026-10-01; tsc --noEmit returns 0 errors, oxlint 0 warnings and 0 errors, Jest 2 suites and 3 tests passing.
Note: lint rules are enforced with oxlint rather than ESLint. The deviation was accepted on 2026-10-01 because oxlint is the repository standard for the backend, while the frontend uses ESLint.

S1-06 — Configure TypeScript (frontend)
Owner: Aravinth G
Status: Completed
Evidence: tsconfig strict true with the @/* to ./src/* alias; .eslintrc.json and .prettierrc in 2d6380be; tsc --noEmit 0 errors, next lint 0 warnings.

S1-07 — Create environment configuration
Owner: not assigned
Status: Completed
Evidence: .env.example at root in db698757 and a second one in apps/web; .gitignore blocks .env, .env.development, .env.local and .env.*.local in e04966bb; local values kept out of git.

S1-08 — Establish Node.js version convention
Owner: not assigned
Status: Completed
Evidence: .nvmrc and .node-version set in 0cf0b869; root engines constraint; CI runs on Node 20; README prerequisites section added in 51d69169 on 2026-10-01.

S1-09 — Establish Git workflow
Owner: not assigned
Status: Completed
Evidence: README workflow sections in 2d85a525; PR template and issue templates in 73d60bdb; conventional commits used throughout.

S1-10 — Create development setup documentation
Owner: Aakash
Status: Not done
Evidence: docs/DEVELOPMENT_SETUP.md was never committed and does not appear anywhere in git history. The root README is 39 lines and contains only the Prerequisites and Git Workflow sections, so 7 of the 9 required sections are still missing.

S1-11 — Validate local setup
Owner: not assigned
Status: Completed
Evidence: verified live on 2026-10-01. Backend /health returns 200, frontend returns 200 on port 3001, /api/health returns 200, 6 of 6 containers healthy, CI green.

Sprint 1 result: 10 completed, 1 not done.

3.2 Sprint 2 — Foundation Setup, Task Execution and Full Stack Validation

S2-01 — Set Up CI/CD Pipeline
Owner: Aakash
Dependency: none
Status: Completed
Configured the GitHub Actions workflow for automated project validation.
Completed work:
* CI workflow with PostgreSQL and Redis services in 1d29c7dc
* backend-ci and frontend-ci split into parallel jobs in d78efc7c
* binary permission and lockfile cache fixes in a6045f8b and ff4e5c41
* Jest ESM support on Node 20 in 7d5b4d10

S2-02 — Create Docker Compose for Frontend
Owner: Aakash
Dependency: S2-07
Status: Completed
Containerized the Next.js frontend application.
Completed work:
* apps/web/Dockerfile dev image in 6465bb7e and 39998d6c
* frontend dev service added to compose in 9fb8aa94
* port mapping 3001 to 3000
* container naming and configuration issues resolved
* web image tagged dev instead of latest in d3e6b1ae

S2-03 — Create Docker Compose for Backend
Owner: Aravinth
Dependency: S2-07
Status: Completed
Containerized the NestJS identity-access service.
Completed work:
* backend service added to compose in a583c346
* hot reload on port 4000 in 99ec440a
* containers pinned to Node 20 in 9fb8aa94
* prestart:dev Prisma generate hook in c4846f40 on 2026-10-01

S2-04 — Configure Backend Health Checks
Owner: Aravinth
Dependency: S2-03
Status: Completed
Implemented backend health monitoring for the infrastructure services.
Completed work:
* health controller with PostgreSQL, Redis and MongoDB checks in a0888fd4
* typed mock added so tsc --noEmit passes in b95f4268
* latency reported per service
* live /health returns 200

S2-05 — Configure Frontend API Integration
Owner: Aakash
Dependency: S2-02, S2-04
Status: Completed
Configured the frontend API communication layer.
Completed work:
* Axios ^1.20.0 installed
* server-side proxy at apps/web/src/app/api/health/route.ts in 9349180f
* CORS and API_URL enabled in 60270c92
* dependency health widget in the UI in b1ea5713
* live /api/health returns 200
Open item: docker-compose.yml does not forward CORS_ORIGINS. Tracked as M2-3-02.

S2-06 — MS-01 Completion Review
Owner: Aakash, Aravinth, Sarjun
Dependency: S2-14
Status: Completed, Aravinth countersign pending
Review areas: infrastructure setup, Docker Compose configuration, frontend integration, backend health validation, database connectivity, CI checks, full stack status and sprint documentation.
Evidence: the full review is recorded in section 7.3. 14 of 15 Sprint 2 tasks accepted with commit-hash evidence and a live re-validation at review time. Sarjun and Aakash have accepted. Aravinth countersign pending.

S2-07 — Create Docker Compose for PostgreSQL
Owner: Sarjun
Dependency: none
Status: Completed
Established the base Docker Compose structure and the PostgreSQL service.
Completed work:
* canonical compose skeleton in 79589893
* Docker network configured
* PostgreSQL 16-alpine with auth, volume and healthcheck
* ${POSTGRES_PASSWORD:?} guard added
* images renamed to iihub-* in 4aba833a
* .env.example template in db698757 and 369105e8

S2-08 — Create Docker Compose for MongoDB
Owner: Sarjun
Dependency: S2-07
Status: Completed
Completed work:
* MongoDB 7 with auth, named volume and healthcheck in d699d4c3
* networking and port mapping configured
* verified live, returns {"ok":1}

S2-09 — Create Docker Compose for Redis
Owner: Sarjun
Dependency: S2-08
Status: Completed
Completed work:
* Redis 7-alpine with optional requirepass, appendonly yes and healthcheck in 25b53986
* networking and port mapping configured
* verified live, PING returns PONG and set/get round-trip works

S2-10 — Create Docker Compose for Typesense
Owner: Sarjun
Dependency: S2-09
Status: Completed
Completed work:
* typesense service with TYPESENSE_API_KEY, healthcheck and volume in 71e27d78
* networking and startup configured
* verified live, returns {"ok":true} on port 8108

S2-11 — Configure Database Connections
Owner: Sarjun
Dependency: S2-07, S2-08, S2-09, S2-10, S2-04
Status: Completed
Completed work:
* database credentials and connection pools configured
* docker-compose.yml DATABASE_URL with the ${POSTGRES_PASSWORD:?} guard
* Prisma datasource and pool sizing in 6230adb7
* verified live through /health and psql SELECT 1

S2-12 — Create Initial Database Migrations
Owner: Sarjun
Dependency: S2-07
Dates: 2026-09-27 to 2026-09-28
Status: Completed
Completed work:
* Prisma configured with PostgreSQL connection and pool sizing in 6230adb7
* migration 20260927194100_create_users_sessions_tables in 95e51c05
* migration applied and verified live

S2-13 — Validate Full Stack
Owner: Aakash, Aravinth, Sarjun
Dependency: S2-05, S2-11, S2-12, S2-15
Date: 2026-10-01
Status: Completed
Result: 11 of 11 checks passed. See section 6.

S2-14 — Update Documentation
Owner: Aakash
Dependency: S2-13
Status: In progress
MS-01 handover documentation. Milestone_1_Status.xlsx and Sprint_2_Task_Chain.xlsx were produced by Sarjun on 2026-10-01. This milestone summary is the remaining deliverable.

S2-15 — Configure CI Checks
Owner: Aravinth, Aakash
Dependency: S2-01
Status: Completed
Completed work:
* ci.yml runs oxlint --deny-warnings, npm test and npm run build in two parallel jobs
* Jest ESM and tsconfig fixes in bde76b0b, 258d1984 and 309493b1
* re-run on 2026-10-01: backend oxlint 0/0 and tsc 0, web next lint 0 and tsc 0
Gap: apps/web has no test script, so the CI test step does nothing for the frontend. Tracked as M2-4-06.

Sprint 2 result: 14 completed, 1 in progress.

---

4. Detailed Work Breakdown by Member

4.1 Aakash — Frontend and Pipeline Lead

Primary responsibilities:
* CI/CD pipeline setup
* Frontend Docker configuration
* Next.js API integration and Axios client
* Frontend environment configuration
* CI validation
* Sprint documentation

Completed tasks:
* S1-03 Initialize frontend project (with Aravinth)
* S2-01 Set up CI/CD pipeline
* S2-02 Create Docker Compose for Frontend
* S2-05 Configure Frontend API Integration
* S2-15 Configure CI Checks (with Aravinth)
* S2-13 Validate Full Stack (all three)

Open:
* S1-10 development setup documentation, not done
* S2-14 documentation, in progress

4.2 Aravinth — Backend and Microservices Lead

Primary responsibilities:
* Backend Docker configuration
* NestJS service setup
* Backend health monitoring
* Database health validation
* Backend CI checks

Completed tasks:
* S1-03 Initialize frontend project (with Aakash)
* S1-04 Initialize backend project (with Sarjun)
* S1-06 Configure TypeScript for the frontend
* S2-03 Create Docker Compose for Backend
* S2-04 Configure Backend Health Checks
* S2-15 Configure CI Checks (with Aakash)
* S2-13 Validate Full Stack (all three)

4.3 Sarjun — Infrastructure and Database Lead

Primary responsibilities:
* Docker Compose infrastructure
* PostgreSQL, MongoDB, Redis and Typesense setup
* Database migrations and connectivity
* Infrastructure documentation

Completed tasks:
* S1-04 Initialize backend project (with Aravinth)
* S1-05 Configure TypeScript for the backend
* S2-07 Create Docker Compose for PostgreSQL
* S2-08 Create Docker Compose for MongoDB
* S2-09 Create Docker Compose for Redis
* S2-10 Create Docker Compose for Typesense
* S2-11 Configure Database Connections
* S2-12 Create Initial Database Migrations
* S2-13 Validate Full Stack (all three)

---

5. Key Code and Configuration Changes

5.1 Frontend API Integration

Axios is the frontend HTTP client. Requests are centralized through a small client module with an ApiError type and a response interceptor.

* API client: apps/web/src/lib/api/client.ts
* Health typing and helpers: apps/web/src/lib/api/health.ts
* Server-side proxy: apps/web/src/app/api/health/route.ts
* Health widget: apps/web/src/components/health-status.tsx
* Health check script: apps/web/scripts/check-health.mjs
* Frontend page: apps/web/src/app/page.tsx

The browser uses NEXT_PUBLIC_API_URL for direct calls. The Next.js server inside Docker uses API_URL, which must point at http://identity-access:4000 because localhost inside a container refers to the container itself.

5.2 Backend Health Monitoring

GET /health reports per-service state and latency, and returns 200 when all three dependencies are up. It returns 503 with status degraded otherwise.

```
{"service":"identity-access","status":"ok",
 "checks":{"postgresql":{"status":"up","latencyMs":9},
           "redis":{"status":"up","latencyMs":10},
           "mongodb":{"status":"up","latencyMs":9}}}
```

Measured on 2026-10-01.

5.3 Docker and Compose

* A single root docker-compose.yml defines postgres, mongo, redis, typesense, identity-access and web.
* Named volumes hold data and node_modules (api_node_modules, web_node_modules).
* Every service has a healthcheck and web waits for postgres to become healthy.
* services/identity-access is bind-mounted to /app for hot reload.
* The backend listens on 4000 and the frontend maps 3001 to the container's 3000.

5.4 Prisma Generation

Commit c4846f40 added a prestart:dev hook alongside the existing postinstall hook.

```
"postinstall": "prisma generate",
"prestart:dev": "prisma generate",
```

The generated client at src/generated is gitignored, so a fresh clone or pull has none. Without it Nest fails with TS2307 Cannot find module '../generated/prisma/client' and the application never boots. Docker makes this worse because the bind mount covers the image's copy of src.

The fix works because npm runs prestart:dev before start:dev, so the client is rebuilt automatically in the container and on any host. Verified by deleting the folder, restarting the container and watching it regenerate in 120ms with /health returning 200.

5.5 Repository Hygiene and Build Cleanup

* 1491a63c — updated .gitignore so dist, source maps and generated files are no longer tracked, added rules for local module caches and removed already-tracked build artifacts.
* e04966bb — added .env.development to .gitignore so local values never enter git.
* 5aadb7b3 — removed 19 empty and boilerplate READMEs. Only the root README remains.

---

6. Full Stack Verification

Task: S2-13 Validate Full Stack
Verified: 2026-10-01
Result: 11 of 11 checks passed

6.1 Service status

```
NAME                    STATUS          PORTS
iihub-web               Up (healthy)    0.0.0.0:3001->3000/tcp
iihub-identity-access   Up (healthy)    0.0.0.0:4000->4000/tcp
iihub-postgres          Up (healthy)    0.0.0.0:5432->5432/tcp
iihub-mongo             Up (healthy)    0.0.0.0:27017->27017/tcp
iihub-redis             Up (healthy)    0.0.0.0:6379->6379/tcp
iihub-typesense         Up (healthy)    0.0.0.0:8108->8108/tcp
```

6.2 Check results

* Git synced with team — passed. 0 ahead, 0 behind, clean tree.
* Pull safe with no conflicts — passed. Already up to date, exit 0.
* Containers — passed. 6 of 6 healthy.
* Backend health — passed. curl http://localhost:4000/health returns HTTP 200.
* Frontend proxy — passed. GET /api/health returns HTTP 200 targeting identity-access:4000.
* PostgreSQL — passed. psql SELECT 1 returns 1.
* Redis cache write and read — passed. set returns OK, get returns the stored value.
* MongoDB — passed. Returns {"ok":1}.
* Typesense — passed. Returns {"ok":true} with HTTP 200 on port 8108.
* Fix B present in the shared repository — passed. prestart:dev exists in HEAD.
* Frontend in browser — passed. Both probes report Connected, 92ms direct and 322ms proxy, with 0 console errors and 0 warnings.

6.3 Frontend verification

URL: http://localhost:3001

* Application loaded successfully on Next.js 14.2.35.
* Direct connection (Axios) called GET http://localhost:4000/health and connected.
* Proxy connection (Fetch) called GET /api/health and connected.
* Dependency status shown live: postgresql up, redis up, mongodb up.
* No runtime console errors.

6.4 CI validation

* Backend: oxlint 0 warnings and 0 errors, tsc --noEmit 0 errors, Jest passing.
* Frontend: next lint 0 warnings, tsc --noEmit 0 errors, production build succeeds.
* Frontend npm test does nothing because the script is missing. Tracked as M2-4-06.

6.5 Post-pull re-verification

Five teammate commits were pulled on 2026-10-01 (51d69169, e04966bb, 556c32ea, 5aadb7b3, d3e6b1ae). The code gates were then re-run on C:\Aakash\iihub-aems:

* npm ci --no-audit --no-fund — exit 0, 652 packages, postinstall regenerated the Prisma client in 54ms.
* tsc --noEmit with the new strict true setting — exit 0.
* oxlint src/ test/ — 0 warnings and 0 errors on 11 files.
* jest — 2 suites and 3 tests passed.
* Frontend tsc --noEmit — exit 0.

The strict mode change in 556c32ea does not break the build.

The live container check in 6.1 to 6.3 ran earlier the same day, before these five commits. Those commits only touch .gitignore, tsconfig.json, the docker-compose image tag and README files, so no runtime code changed. Re-run docker compose up -d --build and the eleven checks when Docker is available again, because the engine was not running at the time of the pull.

---

7. Milestone Completion Status

7.1 Task totals

* Sprint 1: 10 completed out of 11. Open item S1-10.
* Sprint 2: 14 completed out of 15. Open item S2-14.
* MS-01 total: 24 completed out of 26.

7.2 Completed areas

Frontend containerization, backend containerization, PostgreSQL, MongoDB, Redis, Typesense, database migrations, database connectivity, Axios API integration, backend health checks, CI/CD pipeline, CI validation, full stack verification and sprint documentation.

7.3 MS-01 completion review

This is the final task of the chain. All three owners review and sign off MS-01.

Acceptance: 14 of 15 Sprint 2 tasks accepted with commit-hash evidence. Each accepted task carries the commits that implement it, listed in section 3.2. The remaining task is S2-14, which is this document, landed on 2026-10-02.

Live re-validation at review time:

* Git state: 0 ahead, 0 behind, clean tree.
* Containers: 6 of 6 healthy, stable for more than two hours.
* Backend health: GET http://localhost:4000/health returns 200.
* Frontend: http://localhost:3001 returns 200.
* Code gates: oxlint, tsc and Jest all clean.

Open items handed to MS-02 are listed in section 7.4.

Sign-off:

* Sarjun: accepted 2026-10-01.
* Aakash: countersigned 2026-10-02 with this document.
* Aravinth: countersign pending.

Verdict: MS-01 accepted, with one countersign outstanding.

7.4 Known gaps handed to MS-02

* M2-4-06 — apps/web has no test script, so the CI test step does nothing for the frontend.
* M2-3-02 — CORS_ORIGINS is not forwarded by compose, and API_URL is missing from .env.example.
* M2-3-04 — the pull ritual (git pull, npm install, docker compose up -d --build) is undocumented.
* S1-10 — the 9-section README and docs/DEVELOPMENT_SETUP.md have not been written.
* GitHub branch protection rules could not be verified locally because no gh CLI is available on the machine.

7.5 Next steps

1. Aravinth countersigns the review in section 7.3.
2. MS-01 closes and MS-02 Core Auth and OTP begins.
