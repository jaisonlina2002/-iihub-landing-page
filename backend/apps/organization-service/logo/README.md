# logo

Organisation and institution logos: upload, checks and serving.

## What is inside

| Name | What it is |
|---|---|
| `logo-policy.ts` | Exports `IncomingLogoFile`, `InspectedLogo`, `inspectLogo` |
| `logo-scan.service.ts` | `LogoScanService` and `LogoScanWorker`: the background malware scan of logos (async container); a clean logo goes live on the public page, an infected one is never shown. An outage retries for three days then marks the row `stalled` (file kept). Audited; infected, failed and stalled go after 30 days. |
| `logo.constants.ts` | Limits and message bodies for the org/institution logo. |
| `logo.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `org-logo.controller.ts` | HTTP endpoints under `/api/org/logo`. |
| `org-logo.service.ts` | Logic for org logo. `OrgLogoService`: `upload()`, `status()`, `remove()`, `publicLogo()` |

Tests: 3 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/org/logo`
- **PostgreSQL tables used** (Prisma model names): `institution`, `institutionMember`, `orgLogo`, `orgMember`, `organization`, `user`
- **Uses these modules:** `identity-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


## Scanner outages (2026-11-25)

The logo scan uses the shared queue in `backend/libs/storage/scan-queue.ts`:
an outage keeps the row `pending`, then `stalled` after three days. The logo is
kept; only a missing file is `failed`. A clean logo that cannot be moved to the
clean area is logged as `logo.scan.storage_error` and retried the same way.

_Keep this file current when you add, move or remove files here._
