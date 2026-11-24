# academic

An institution's academic lists: its departments and its courses and programmes.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `academic.constants.ts` | Message bodies, caps and the allowed value sets for the academic lists. |
| `academic.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `institution-academic.controller.ts` | HTTP endpoints under `/api/institution/academic`. |
| `institution-academic.service.ts` | Logic for institution academic. `InstitutionAcademicService`: `list()`, `createDepartment()`, `updateDepartment()`, `deleteDepartment()`, `createCourse()`, `updateCourse()`... |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/institution/academic`
- **PostgreSQL tables used** (Prisma model names): `institutionCourse`, `institutionDepartment`
- **Uses these modules:** `identity-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
