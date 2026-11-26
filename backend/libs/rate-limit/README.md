# rate-limit

Request limits: per user when signed in, per IP address when not.

## What is inside

| Name | What it is |
|---|---|
| `rate-limit.constants.ts` | Constants this module shares. Exports `RATE_LIMIT_REDIS_CLIENT`, `RATE_LIMITS`, `WEEKLY_INVITATION_LIMIT`, `INVITATION_WINDOW_SECONDS` |
| `rate-limit.guard.ts` | Checks each request before it reaches the handler. |
| `rate-limit.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `rate-limit.service.ts` | Logic for rate limit. `RateLimitService`: `checkLimit()`, `checkLogin()`, `checkOtp()`, `checkRegistration()`, `checkSearchSuggest()`, `checkSearchResults()` (per user when signed in, per IP when signed out), plus other route buckets. |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Uses these modules:** `apps`, `cache`


_Keep this file current when you add, move or remove files here._
