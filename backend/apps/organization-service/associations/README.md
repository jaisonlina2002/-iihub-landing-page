# associations

Consented links between a person and an institution (student, alumni, faculty and others), the institution's Student Directory, and "Notify my students" for institution posts.

## What is inside

| Name | What it is |
|---|---|
| `association-retention.service.ts` | Background sweep: deletes rejected and withdrawn associations 12 months after they closed. |
| `associations.controller.ts` | HTTP endpoints under `/api/associations` (the person's side: ask to join, accept, decline, withdraw). |
| `associations.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `associations.service.ts` | Logic for associations. `AssociationsService`: the state machine (pending, active, rejected, withdrawn), the institution's lists and the Student Directory. |
| `dto/` | Request bodies and query strings, validated. |
| `institution-associations.controller.ts` | HTTP endpoints under `/api/institution/associations` (institution admins only: requests, invites, directory, details). |
| `institution-fanout-worker.service.ts` | Background worker: drains the "Notify my students" jobs in chunks. |
| `institution-post-fanout.service.ts` | Writes one notification per confirmed student for an institution post. |

Tests: 3 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/associations`, `/api/institution/associations`
- **PostgreSQL tables used** (Prisma model names): `institutionAssociation`, `institutionFanoutJob`, `institutionDepartment`, `institutionCourse`, `institution`, `institutionMember`, `user`, `auditLog`
- **Background work:** `association-retention.service.ts`, `institution-fanout-worker.service.ts` (both check `runsBackgroundWork()`)
- **Uses these modules:** `audit`, `auth`, `notifications`, `prisma`
- **Runs in:** core (requests) and async (background work) on staging. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
