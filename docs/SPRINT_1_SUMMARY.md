> **SUPERSEDED (2026-10-09)** — historical Sprint 1 record, kept for the
> audit trail. Some references inside (e.g. `docs/DEVELOPMENT_SETUP.md`) no
> longer exist; current guidance lives in the root README, and Sprint 2 / 3
> are in `docs/SPRINT_2_SUMMARY.md` and `docs/SPRINT_3_SUMMARY.md`.

IIHUB AEMS — Sprint 1: Foundation & Baseline Summary

1. Overview

Sprint: 1 (Foundation & Workspace Setup)
Status: Completed
Branch: feature/sprint-1-foundation
Target Services: Root Workspace, Infrastructure, Identity & Access


2. Key Objectives & Deliverables Completed

A. Environment & Runtime Conventions

- Pinned Node.js runtime to v20 LTS across the repository.
- .nvmrc configured with v20.18.0.
- .node-version configured with 20.18.0.
- Root package.json enforces Node.js version: >=20.0.0 <21.0.0.
- Root package.json enforces npm version: >=10.0.0.


B. Documentation Architecture

Created docs/DEVELOPMENT_SETUP.md containing:

- System prerequisites checklist: Node.js, Docker, Git.
- Local database orchestration using Docker Compose.
- PostgreSQL, MongoDB, and Redis local setup.
- Microservices run scripts.
- Git branching strategy.
- Conventional Commits guidelines.


C. Repository Hygiene & Git Standards

- Branch naming convention established:
  feature/sprint-<number>-<task>

- Clean working tree maintained.

- Conventional commits used:
  chore(foundation): establish Node.js v20 convention
  docs(foundation): add local development setup guide


3. Technology Stack Baseline

Runtime: Node.js v20.18.0 LTS
Framework: NestJS 10.x
Relational Database: PostgreSQL - Port 5432
Document Store: MongoDB - Port 27017
Cache & Queue: Redis - Port 6379
Containerization: Docker / Compose v24+


4. Next Steps - Sprint 2 Roadmap

1. Configure automated GitHub Actions CI pipeline using .github/workflows/ci.yml.

2. Attach Docker container services such as PostgreSQL and Redis to the CI pipeline for integration tests.

3. Open a Pull Request to merge feature/sprint-1-foundation into development.