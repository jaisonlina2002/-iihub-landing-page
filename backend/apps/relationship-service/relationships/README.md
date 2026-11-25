# relationships

The network: connections, invitations, follows, blocks, suggestions and sending an organisation's posts to its followers.

## What is inside

| Name | What it is |
|---|---|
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

Tests: 5 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/orgs`, `/api/relationships`
- **PostgreSQL tables used** (Prisma model names): `orgFanoutJob`, `orgFollow`, `organization`, `post`, `user`, `userConnection`, `userEducation`, `userEmployment`
- **Background work:** `org-fanout-worker.service.ts` (runs on a timer inside the process)
- **Uses these modules:** `identity-service`, `notification-service`, `profile-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
