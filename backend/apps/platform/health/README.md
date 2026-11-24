# health

The /health endpoint: checks PostgreSQL, Redis and MongoDB and answers ok or degraded.

## What is inside

| Name | What it is |
|---|---|
| `health.controller.ts` | HTTP endpoints. |
| `health.service.ts` | Logic for health. `HealthService`: `checkPostgres()`, `checkRedis()`, `checkMongo()`, `checkAll()` |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Uses these modules:** `identity-service`


_Keep this file current when you add, move or remove files here._
