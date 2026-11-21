# auth

Sign-up, sign-in, sign-out, password reset, Google sign-in, sessions and roles, for people and for organisations.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes for the sign-in and sign-up endpoints, with their validation rules. |
| `google/` | Google sign-in (OAuth): the redirect, the callback and linking a Google account. |
| `rbac/` | Roles and permission checks (who may do what), including platform-admin sign-in. |
| `registration/` | Creating new accounts: people, organisations and institutions, with email verification codes. |
| `session/` | Sign-in sessions: cookies, access tokens, the session guard on every request, signed-in devices, trusted devices and ending sessions. |
| `auth.controller.ts` | HTTP endpoints under `/api/auth`. |
| `auth.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `auth.service.ts` | Logic for auth. `AuthService`: `validateCredentials()`, `findUserProfile()`, `findFirstNameByEmail()`, `findUserIdByIdentifier()`, `clearFailedLogin()`, `recordFailedLogin()`... |
| `org-auth.controller.ts` | HTTP endpoints under `/api/auth/org`. |

Tests: 8 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/auth`, `/api/auth/org`, `/api/session`
- **PostgreSQL tables used** (Prisma model names): `institution`, `institutionMember`, `orgMember`, `organization`, `platformAdmin`, `user`, `userDevice`, `userSession`
- **Background work:** `session/device-retention.service.ts` (runs on a timer inside the process)
- **Uses these modules:** `audit`, `common`, `dto`, `geo`, `notifications`, `organisation`, `otp`, `posts`, `prisma`, `rate-limit`, `redis`, `registration`, `session`
- **Runs in:** core (staging). Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
