# people

People: a person's public profile by username, and searching people.

## What is inside

| Name | What it is |
|---|---|
| `people.controller.ts` | HTTP endpoints under `/api` and search aliases (`/api/search`, `/api/people/search`, `/people/search` + suggest). Search allows optional auth, applies per-user/per-IP rate limits (typeahead looser), and records metrics. |
| `people.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `people.service.ts` | Logic for people. `PeopleService`: `profile()` |
| `profile-access.ts` | Who may see a person's whole profile. |

Tests: 4 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api`
- **PostgreSQL tables used** (Prisma model names): `user`, `userConnection`
- **Uses these modules:** `identity-service`, `relationship-service`, `search-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
