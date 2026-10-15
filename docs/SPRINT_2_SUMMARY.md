# Sprint 2 — Environment & Database Foundation (Summary)

**Milestone:** MS-01 Foundation · **Sprint window:** 2026-09-28 → 2026-10-03
**Branch:** `milestone-1-foundation` · **Status:** Completed (MS-01 approved by all three owners)

## 1. Goal

Turn the Sprint 1 workspace into a running, containerised full stack: CI,
Docker Compose for every service, the database connection and first
migration, health checks, and a full-stack validation.

## 2. What was delivered

- **CI/CD:** GitHub Actions workflow with a backend job (PostgreSQL + Redis
  services) and a frontend job; lint, type-check, tests and build run on
  every push.
- **Docker Compose:** `postgres` (16), `mongo` (7), `redis` (7, append-only
  persistence), `typesense` (28), `identity-access` (NestJS, hot reload) and
  `web` (Next.js dev image) on the `iihub-net` network, each with a health
  check and a named volume.
- **Database:** Prisma + PostgreSQL connection with pool sizing, and the first
  migration (`users` and `sessions` tables, UUID keys).
- **Backend health:** `GET /health` reports PostgreSQL, Redis and MongoDB state.
- **Frontend integration:** server-side `/api/health` proxy, `API_URL`/CORS,
  and a dependency-health widget.
- **Full-stack validation (2026-10-01):** 6/6 containers healthy, `/health`
  200 with all three stores up, `psql` / Redis / Mongo / Typesense round-trips,
  git clean, lint + type-check clean on both apps.

## 3. Tasks

| Task | Name | Owner | Completed | Status |
| --- | --- | --- | --- | --- |
| S2-01 | Set up CI/CD pipeline | Aakash | 2026-09-25 | Completed |
| S2-02 | Create Docker Compose (Frontend) | Aakash | 2026-09-29 | Completed |
| S2-03 | Create Docker Compose (Backend) | Aravinth | 2026-09-29 | Completed |
| S2-04 | Configure backend health checks | Aravinth | 2026-09-28 | Completed |
| S2-05 | Configure frontend API integration | Aakash | 2026-09-28 | Completed |
| S2-06 | MS-01 completion review | All 3 | 2026-10-01 | Completed |
| S2-07 | Create Docker Compose (PostgreSQL) | Sarjun | 2026-09-26 | Completed |
| S2-08 | Create Docker Compose (MongoDB) | Sarjun | 2026-09-25 | Completed |
| S2-09 | Create Docker Compose (Redis) | Sarjun | 2026-09-25 | Completed |
| S2-10 | Create Docker Compose (Typesense) | Sarjun | 2026-09-26 | Completed |
| S2-11 | Configure database connection | Sarjun | 2026-09-28 | Completed |
| S2-12 | Create initial database migrations | Sarjun | 2026-09-28 | Completed |
| S2-13 | Validate Full Stack | All 3 | 2026-10-01 | Completed |
| S2-14 | Update documentation | Aakash | 2026-10-01 | Completed |
| S2-15 | Configure CI checks | Aravinth + Aakash | 2026-09-25 | Completed |

S2-14 (documentation) was delivered by Aakash as the Milestone 1 summary
(`docs/Milestone-1-Summary.md`, commit `b26e505f`); the MS-01 review was then
approved by all three owners (`d3aa6cd5`).

## 4. Carried into Milestone 2

- The `apps/web` test script and CI gate (M2-4-06) — CI's frontend test step
  did nothing until a real script existed.
- `CORS_ORIGINS` / `API_URL` not forwarded by Docker Compose (fixed in M2-3-02).
- Staging deploy has no host or key yet (M2-4-07).
