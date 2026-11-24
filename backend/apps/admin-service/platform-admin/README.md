# platform-admin

The platform super admin's own module: sign-in through a separate door and
cookie (`i2hub_pa`), the organisation/institution review queue, and the audit
trail for every decision. It is deliberately distinct from an organisation
membership admin (`org_members.role = admin`), which only manages that page.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `platform.constants.ts` | Shared constants: review statuses, org kinds, decision actions and their transitions. |
| `platform.controller.ts` | HTTP endpoints under `/api/platform`. |
| `platform-admin.module.ts` | `PlatformAdminModule`: controllers, providers and imports. |
| `platform.service.ts` | `PlatformService`: `validateLogin()`, `recordLogin()`, `list()`, `decide()` |
| `*.spec.ts` | API route audit and outbox tests. |

## Facts

- **Routes:** `/api/platform`
- **PostgreSQL tables used** (Prisma model names): `institution`, `organization`, `platformAdmin`
- **Uses these modules:** `identity-service`, `notification-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.

_Keep this file current when you add, move or remove files here._
