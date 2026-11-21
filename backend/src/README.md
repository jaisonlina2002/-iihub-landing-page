# src

The backend source code. One folder per product area (module); shared plumbing (database clients, cache, storage, mail, audit) sits beside them.

## What is inside

| Name | What it is |
|---|---|
| `academic/` | An institution's academic lists: its departments and its courses and programmes. |
| `account/` | The signed-in person's account: details, data export and account deletion (which reaches every table that holds their data). |
| `affiliations/` | Who works or studies at an organisation or institution (the People tab), and removing someone from it. |
| `alerts/` | Custom alerts a person sets up (for example "new internships in Chennai"): the rules, matching new posts against them, history and the daily digest. |
| `applications/` | Applications to job and internship openings: applying with a resume and note, the applicant's own list, and the organisation's list with decisions. |
| `associations/` | Consented links between a person and an institution, the Student Directory, and "Notify my students". |
| `audit/` | Writes audit_log rows: who did what, when, from where. |
| `auth/` | Sign-up, sign-in, sign-out, password reset, Google sign-in, sessions and roles, for people and for organisations. |
| `common/` | Small generic helpers used by many modules (allowed origins, paging, age, slugs). |
| `geo/` | City lookup from the shortened IP network, for the signed-in devices list. |
| `health/` | The /health endpoint: checks PostgreSQL, Redis and MongoDB and answers ok or degraded. |
| `logo/` | Organisation and institution logos: upload, checks and serving. |
| `mail/` | Sending email: the outbox table, the worker that sends it, templates and the daily digest. |
| `media/` | Checks every upload must pass before it is accepted: file type, size, zip contents, dangerous names. |
| `media-processor/` | Entry point of the processor container: decodes and re-encodes uploaded images in a sandbox with no database and no internet. |
| `media-store/` | Images people upload (profile photos, covers, logos, post images): storage, signed links, scanning and the media worker. |
| `mongo/` | The MongoDB client (notifications are stored in MongoDB). |
| `notifications/` | The in-app notifications: the bell, live updates over Socket.IO, notification preferences, unsubscribe links and retention. |
| `organisation/` | Organisation and institution pages: profile, workspace dashboard, post insights, verification and public pages. |
| `otp/` | One-time codes sent by email (and later SMS) for sign-in and verification. |
| `people/` | People: a person's public profile by username, and searching people. |
| `platform/` | Tools for platform staff: verifying organisations and institutions. |
| `post/` | A post itself: drafts, publishing, attachments, document access requests and NDAs. |
| `posts/` | Everything around published posts: the feed, likes, reshares, comments and replies, applying, and a person's own posts. |
| `prisma/` | The PostgreSQL client (Prisma), shared by every module. |
| `profile/` | A person's own profile: editing it, education, employment, skills, resume upload and who may see each part. |
| `rate-limit/` | Request limits: per user when signed in, per IP address when not. |
| `redis/` | The Redis client and the one list of key prefixes. |
| `relationships/` | The network: connections, invitations, follows, blocks, suggestions and sending an organisation's posts to its followers. |
| `storage/` | Saving and reading uploaded files (local disk in development, object storage in production) and the virus scan. |
| `app.controller.ts` | HTTP endpoints. |
| `app.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `app.service.ts` | Logic for app. `AppService`: `getHello()` |
| `main.ts` | Main. |

Tests: 4 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
