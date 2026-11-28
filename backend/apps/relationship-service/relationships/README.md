# relationships

The network: connections, invitations, follows, blocks, suggestions and sending an organisation's posts to its followers.

## What is inside

| Name | What it is |
|---|---|
| `connection-groups.query.ts` | The Connections tab: connections grouped by the places the viewer shares with them (college or institute, school, other education, current or previous employer), with distinct-people counts, search and keyset paging in both orders. `connectionSummary()`, `connectionPage()`. |
| `dto/` | Request body shapes and their validation rules. |
| `how-met.ts` | "How do you know them?" for a connection request. |
| `org-fanout-worker.service.ts` | Logic for org fanout worker. `OrgFanoutWorkerService`: `onApplicationBootstrap()`, `onModuleDestroy()` |
| `org-follow.controller.ts` | HTTP endpoints under `/api/orgs`. |
| `org-follow.service.ts` | Logic for org follow. `OrgFollowService`: `follow()`, `isFollowing()`, `unfollow()`, `following()`; `*ByPost()` for Follow on a post card (`/api/orgs/by-post/:postId/follow`), which finds the organisation from the post so the feed carries no account id. |
| `org-post-fanout.service.ts` | Logic for org post fanout. `OrgPostFanoutService`: `onPublished()`, `drain()`, `purge()`, `processOne()`, `run()` |
| `relationships.controller.ts` | HTTP endpoints under `/api/relationships`. |
| `relationships.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `relationships.service.ts` | Logic for relationships. `RelationshipsService`: `request()`, `accept()`, `decline()`, `withdraw()`, `status()`, `statuses()`... |
| `suggestions.query.ts` | Exports `SuggestionReason`, `SuggestionCandidate`, `SCORES`, `findSuggestions` |

Tests: 7 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/orgs`, `/api/relationships`
- **PostgreSQL tables used** (Prisma model names): `orgFanoutJob`, `orgFollow`, `organization`, `post`, `user`, `userConnection`, `userEducation`, `userEmployment`
- **Background work:** `org-fanout-worker.service.ts` (runs on a timer inside the process)
- **Uses these modules:** `identity-service`, `notification-service`, `profile-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


## Connections tab (2026-11-27)

`GET /api/relationships/connections/summary?q=` returns the total, the people
per category and the groups; `GET /api/relationships/connections?category=&group=&q=&sort=recent|name&cursor=`
returns one page. A group is always one of the viewer's own places, matched by
linked id or else by normalised name (no fuzzy matching); only confirmed
(`active`) entries count. A person can be in several groups, so category and
group counts overlap and never add up to the total. Computed on read from the
existing tables and indexes; no new table. `GET /api/relationships` (the plain
list) is unchanged.

_Keep this file current when you add, move or remove files here._
