# audit

Writes audit_log rows: who did what, when, from where. Consent changes and other state changes must write one.

## What is inside

| Name | What it is |
|---|---|
| `audit.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `audit.service.ts` | Logic for audit. `AuditService`: `logAction()`, `listByTarget()`, `search()` |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **PostgreSQL tables used** (Prisma model names): `auditLog`
- **Uses these modules:** `database`
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
