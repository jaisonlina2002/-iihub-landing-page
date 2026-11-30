# posts

Everything around published posts: the feed, likes, reshares, comments and replies, applying, and a person's own posts.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `activity.service.ts` | Logic for activity. `ActivityService`: `published()`, `recent()` |
| `engagement.service.ts` | Logic for engagement. `EngagementService`: `statsFor()`, `profileStats()`, `statsOne()`, `setLike()`, `setReshare()`, `comments()`... |
| `feed.controller.ts` | HTTP endpoints under `/api/feed`. |
| `feed.service.ts` | Logic for feed. `FeedService`: `counts()`, `page()`, `pagePosts()`, `detail()`, `downloadAttachment()` |
| `post-types.constants.ts` | The configured catalog of universal post types. |
| `post-visibility.ts` | Feed visibility is decided here and only here (M2-5-PST-09). |
| `posts.controller.ts` | HTTP endpoints under `/api/posts`. |
| `posts.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `posts.service.ts` | Logic for posts. `PostsService`: `catalog()`, `creditCheck()`, `creditHistory()` |
| `profile-stats.controller.ts` | HTTP endpoints under `/api/me`. |
| `signup-credits.ts` | Exports `SIGNUP_CREDITS_MAX`, `signupCredits`, `grantSignupCredits` |
| `team-members.ts` | Shared person-field sanitizing for teams, mentors, guides, supervisors and co-authors; platform accounts are verified and public copies omit emails and account ids. |

Tests: 14 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/feed`, `/api/me`, `/api/posts`
- **PostgreSQL tables used** (Prisma model names): `creditLedger`, `institution`, `organization`, `post`, `postApplication`, `postComment`, `postLike`, `postReshare`, `user`, `userConnection`
- **Uses these modules:** `identity-service`, `notification-service`, `post-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._

`GET /api/feed/:postId/attachments/:attachmentId/image?width=480|960` serves a cached display WebP with the same published-post and NDA checks as the file route.
