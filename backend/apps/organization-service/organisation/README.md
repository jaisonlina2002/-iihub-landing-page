# organisation

Organisation and institution pages: profile, workspace dashboard, post insights, verification and public pages.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `org-dashboard.controller.ts` | HTTP endpoints under `/api/org/dashboard`. |
| `org-dashboard.service.ts` | Logic for org dashboard. `OrgDashboardService`: `summary()`, `verification()`, `postInsights()` |
| `org-post-insights.controller.ts` | HTTP endpoints under `/api/org/post-insights`. |
| `org-verification.controller.ts` | HTTP endpoints under `/api/org/verification`. |
| `organisation-profile.controller.ts` | HTTP endpoints under `/api/org/profile`. |
| `organisation-profile.service.ts` | Logic for organisation profile. `OrganisationProfileService`: `get()`, `update()`, `setImage()` |
| `organisation.constants.ts` | Company size bands the profile form offers (organizations.size_band). |
| `organisation.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `pages.controller.ts` | HTTP endpoints under `/api/pages`. |
| `pages.service.ts` | Logic for pages. `PagesService`: `list()`, `find()` |
| `public-courses.ts` | Exports `PublicCourseView`, `PUBLIC_COURSES_MAX`, `fetchPublicCourses` |
| `slug.ts` | Exports `slugify`, `uniqueSlug` |

Tests: 4 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/org/dashboard`, `/api/org/post-insights`, `/api/org/profile`, `/api/org/verification`, `/api/pages`
- **PostgreSQL tables used** (Prisma model names): `accountDailyStats`, `accountStats`, `auditLog`, `creditLedger`, `institution`, `institutionCourse`, `institutionMember`, `orgMember`, `organization`, `post`, `user`
- **Uses these modules:** `feed-service`, `identity-service`, `logo`, `media-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
