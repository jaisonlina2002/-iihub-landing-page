# applications

Applications to job and internship openings: applying with a resume and note, the applicant's own list, and the organisation's list with decisions.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `applications.constants.ts` | Messages, caps and the status set for applications. |
| `applications.controller.ts` | HTTP endpoints under `/api/applications`. |
| `applications.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `applications.service.ts` | Logic for applications. `ApplicationsService`: `state()`, `create()`, `sent()`, `received()`, `setStatus()`, `withdraw()`... |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/applications`
- **PostgreSQL tables used** (Prisma model names): `institution`, `institutionMember`, `orgMember`, `organization`, `post`, `postApplication`, `user`, `userResume`
- **Uses these modules:** `identity-service`, `media-service`, `notification-service`, `profile-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
