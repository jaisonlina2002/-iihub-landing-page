# affiliations

Who works or studies at an organisation or institution (the People tab), and removing someone from it.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `affiliations.controller.ts` | HTTP endpoints under `/api/affiliations`. |
| `affiliations.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `affiliations.service.ts` | Logic for affiliations. `AffiliationsService`: `searchPages()`, `checkLinks()`, `syncUser()`, `peopleOf()`, `adminList()`, `adminRemove()`... |
| `org-people.controller.ts` | HTTP endpoints under `/api/org/people`. |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/affiliations`, `/api/org/people`
- **PostgreSQL tables used** (Prisma model names): `accountStats`, `affiliationRemoval`, `institution`, `institutionMember`, `orgAffiliation`, `orgMember`, `organization`, `user`, `userEducation`, `userEmployment`
- **Uses these modules:** `identity-service`, `organisation`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
