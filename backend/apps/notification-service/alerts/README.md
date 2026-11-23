# alerts

Custom alerts a person sets up (for example "new internships in Chennai"): the rules, matching new posts against them, history and the daily digest.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `alert-conditions.ts` | Exports `AlertConditions`, `MAX_ITEMS`, `MAX_TEXT`, `NEAR_MAX_KM`, `cityOf`... |
| `alert-matcher.service.ts` | Logic for alert matcher. `AlertMatcherService`: `onPublished()`, `drain()`, `purge()`, `run()` |
| `alert-parser.ts` | Exports `MAX_QUERY_CHARS`, `Understood`, `Ignored`, `ParsedAlert`, `parseAlertText` |
| `alert-worker.service.ts` | Logic for alert worker. `AlertWorkerService`: `onApplicationBootstrap()`, `onModuleDestroy()` |
| `alerts.controller.ts` | HTTP endpoints under `/api/notification-rules`. |
| `alerts.history.ts` | Exports `alertHistory` |
| `alerts.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `alerts.service.ts` | Logic for alerts. `AlertsService`: `list()`, `parse()`, `history()`, `create()`, `update()`, `remove()`... |
| `places.ts` | Indian places, for matching a post's location ("Chennai", "IIT Madras, Chennai", "Tamil Nadu") and for reading "around Trichy" in an alert. |

Tests: 7 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/notification-rules`
- **PostgreSQL tables used** (Prisma model names): `alertMatch`, `alertMatchJob`, `institution`, `notificationRule`, `notificationRuleAnchor`, `orgFollow`, `organization`, `post`, `user`
- **Background work:** `alert-worker.service.ts` (runs on a timer inside the process)
- **Uses these modules:** `feed-service`, `identity-service`, `notifications`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
