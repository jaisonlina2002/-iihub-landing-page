# api-client

The HTTP client to the API: base URL, errors, token refresh, messages for people, health check.

## What is inside

| Name | What it is |
|---|---|
| `api-error.ts` | Exports `normalizeApiError` |
| `client.ts` | Exports `API_BASE_URL`, `resolveTimeoutMs`, `ApiError`, `isApiError`, `getErrorMessage`... |
| `health.ts` | Exports `HealthCheckDetail`, `HealthPayload`, `HealthCheckResult`, `CheckHealthOptions`, `summariseChecks`... |
| `sessionRefresh.ts` | One place that decides when the browser may ask for a fresh sign-in. |
| `user-message.ts` | What a person reads when a request fails. |

Tests: 4 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
