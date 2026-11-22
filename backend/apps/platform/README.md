# platform

Temporary start-up that runs every service as one program (main.ts, app.module.ts) and runs as the core (APP_ROLE=http) and async (APP_ROLE=worker) containers. It shrinks as services are carved out and is deleted with the last one.

## What is inside

| Name | What it is |
|---|---|
| `health/` | The /health endpoint: checks PostgreSQL, Redis and MongoDB and answers ok or degraded. |
| `app.controller.ts` | HTTP endpoints. |
| `app.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `app.service.ts` | Logic for app. `AppService`: `getHello()` |
| `main.ts` | Main: starts the API and, when `METRICS_PORT` is set, the internal metrics listener. |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
