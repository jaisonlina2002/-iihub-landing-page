# profile

A person's own profile: editing it, education, employment, skills, resume upload and who may see each part.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `resume/` | Reading an uploaded resume (PDF or Word) to fill the profile, and storing the file. |
| `profile.constants.ts` | Profile-setup constraints. |
| `profile.controller.ts` | HTTP endpoints under `/api/profile`. |
| `profile.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `profile.service.ts` | Logic for profile. `ProfileService`: `getSetup()`, `saveStep1()`, `saveStep2()`, `saveStep3()`, `getPrivacy()`, `savePrivacy()`... |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/profile`
- **PostgreSQL tables used** (Prisma model names): `user`, `userEducation`, `userEmployment`, `userResume`
- **Uses these modules:** `identity-service`, `media-service`, `organization-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.
- Step 2 retains the legacy replacement contract. `preserveIds` retains included
  owned education and employment rows, clearing verification when their
  institution or employer changes. `appendOnly` adds new entries without
  rewriting existing rows and rejects duplicates and entries over the cap.
  Concurrent step-2 saves serialize on the user row. Clients must deploy after
  the backend that accepts these optional flags.


_Keep this file current when you add, move or remove files here._
