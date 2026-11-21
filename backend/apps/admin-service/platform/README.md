# platform

Tools for platform staff: verifying organisations and institutions.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `platform.constants.ts` | Constants this module shares. Exports `ORG_REVIEW_STATUSES`, `OrgReviewStatus`, `ORG_KINDS`, `OrgKindParam`, `DECISION_ACTIONS`... |
| `platform.controller.ts` | HTTP endpoints under `/api/platform`. |
| `platform.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `platform.service.ts` | Logic for platform. `PlatformService`: `validateLogin()`, `recordLogin()`, `list()`, `decide()` |

## Facts

- **Routes:** `/api/platform`
- **PostgreSQL tables used** (Prisma model names): `institution`, `organization`, `platformAdmin`
- **Uses these modules:** `identity-service`, `notification-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
