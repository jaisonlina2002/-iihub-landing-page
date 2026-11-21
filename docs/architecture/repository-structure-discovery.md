# I2HUB: Repository Structure and Code Organisation Discovery

> **Superseded for the target design** by [`final-repository-structure.md`](final-repository-structure.md) (13 Nov 2026). That file uses lowercase `frontend/` + `backend/` and adds `database/` and `infra/`. This report remains the evidence base: inventory, dependency graph, ownership matrix, path coupling.

| | |
|---|---|
| Date | 13 Nov 2026 |
| Branch inspected | `feature/S6-notifications` @ `724d086b`, with 22 modified and 7 untracked paths in the working tree |
| Method | Read-only. Used `git ls-files`, `grep`, and one throwaway import-graph script kept outside the repo. Nothing was moved, renamed, installed, built or committed. |
| Scope | Whole repository: `apps/web`, `services/identity-access`, infra, CI, docs |

**Evidence labels used throughout**

- **[V] Verified.** Seen in the code, the config or the git index.
- **[U] Exists but unused.** No runtime importer was found. This was checked by reference search, including dynamic `import()`.
- **[P] Proposed.** Not in the repo. It is a recommendation.
- **[?] Unknown or unverified.** Could not be settled by reading the code (for example, who owns a module, or production behaviour).

> **Headline.** The repo is already a two-part monorepo: `apps/web` (Next.js) and `services/identity-access` (NestJS).
>
> **Decision (13 Nov 2026, A1):** the roots will become `Frontend/` and `Backend/`. Part 11.1 lists every reference that move touches: 55 lines in config, CI, scripts and tests, plus comments and docs. The move fixes nothing structural on its own.
>
> The real structural problems are inside each app:
> - The backend has two post modules (`post/` and `posts/`).
> - The backend has three folder-level two-way dependencies, all involving `auth`.
> - The web app has a 56-file catch-all `components/app` folder.
> - Shared components live inside a route folder (`app/profile-setup`).
> - The web app has one runtime import cycle.
> - Six web files are dead.
> - There is one README for the whole repo.

---

## Part 1: Inventory

### 1.1 Root [V]

| Path | What it is |
|---|---|
| `apps/web/` | Next.js web app. 408 tracked files. |
| `services/identity-access/` | NestJS API. 425 tracked files. Despite the name it is the **whole backend**, not just identity. |
| `deploy/staging/` | `Caddyfile`, `.env.example` |
| `docs/` | 30 tracked files. See 1.4. |
| `scripts/` | `ensure-deps.mjs`, `preflight-dev.mjs`, `grant-credits.sql` |
| `.github/` | `workflows/ci.yml`, `workflows/deploy.yml`, 2 issue templates, PR template |
| `package.json` | Root helper scripts only (`dev`, `dev:infra`, `dev:docker`), using `concurrently`. Node `>=24 <25`. It is **not** an npm workspace. |
| `docker-compose.yml` | Local stack: postgres, redis, mongo, api (build `./services/identity-access`), web (build `./apps/web`) |
| `docker-compose.staging.yml` | Staging stack: caddy, postgres 16, redis 7, mongo 7, plus `API_IMAGE` and `WEB_IMAGE` from the deploy workflow |
| `AGENTS.md`, `README.md`, `LICENSE`, `.nvmrc`, `.env.example` | Project-level files |
| Not tracked | `.env` and `.env.development` (git-ignored), `.mcp.json`, `.claude/`, plus three untracked docs: `docs/HANDOFF.md`, `docs/PROJECT_MEMORY.md`, `docs/features/direct-messaging-spec.md` |

Each app has its own `package-lock.json` and `node_modules`. The root has a third one, holding 24 packages.

### 1.2 `apps/web` [V]

- **Stack:**
  - Next.js 15.5 (App Router), React 19.
  - Tailwind with tokens in `globals.css` and `tailwind.config.ts`.
  - Jest + jsdom.
  - ESLint (`next lint`) and Prettier.
- **Config files:**
  - `next.config.mjs`: `output: 'standalone'`, `outputFileTracingRoot` pinned to the app folder, security headers.
  - `tsconfig.json`: alias `@/*` → `./src/*`.
  - `jest.config.js`: `testMatch: **/*.test.ts(x)`, `moduleNameMapper` for `@/`.
  - Also: `Dockerfile`, `.dockerignore`, `postcss.config.mjs`, `.eslintrc.json`, `.prettierrc`.
- **Other folders:** `public/` (Lottie JSON, email PNGs, logos), `scripts/check-health.mjs`, `docs/post-types-reference.md`. The doc lives inside the app folder, not in `/docs`.
- **Source:** 251 runtime `.ts/.tsx` files and 109 test files, all colocated (`*.test.tsx` next to the file under test).
- **Stray build cache:** `src/.next/cache` exists inside `src/`. It is git-ignored, so it is harmless, but it is a leftover from running a tool with the wrong working directory.

### 1.3 `services/identity-access` [V]

- **Stack:**
  - NestJS; Prisma 7 for PostgreSQL 16.
  - The official `mongodb` driver (MongoDB 7); ioredis (Redis 7).
  - Socket.IO, `@nestjs/observe`.
  - Linting with oxlint; Jest on ESM (`--experimental-vm-modules`).
- **Folders:**
  - `prisma/`: `schema.prisma` (33 models), 53 migrations, `seed.sql`, `scale-seed.sql`.
  - `prisma.config.ts`.
  - `scripts/geoip-fetch.mjs` (uncommitted).
  - `test/`: 9 files (e2e config plus integration support).
  - `geoip/`, `var/`, `dist/`, `coverage/`: local and generated, not tracked.
- **Source:** 196 runtime `.ts` files (excluding `src/generated`, the Prisma client) and 103 colocated `*.spec.ts`.

**`src/` folders by tracked file count**

| Folder | Files | Folder | Files |
|---|---|---|---|
| auth | 82 | notifications | 21 |
| profile | 51 | post | 20 |
| posts | 19 | organisation | 18 |
| alerts | 17 | relationships | 13 |
| mail | 11 | account | 10 |
| otp | 8 | people | 8 |
| affiliations | 6 | rate-limit | 6 |
| storage | 6 | common | 5 |
| platform | 5 | audit | 3 |
| health | 3 | media | 3 |
| redis | 3 | prisma | 2 |
| mongo | 1 | geo (uncommitted) | 3 |

Root files in `src/`: `main.ts`, `app.module.ts`, `app.controller.ts`, `app.service.ts`, plus three root-level audit specs (`org-schema.spec.ts`, `post-schema.spec.ts`, `sql-injection-audit.spec.ts`).

### 1.4 `docs/` [V]

- **Top-level docs:**
  - `engineering-baseline.md`
  - `legal/india-privacy-baseline.md`
  - `security/staging-security-audit.md`
  - `adr-notification-store.md`
  - `backend-changes.md`
  - `deployment-rollback.md`
  - `org-dashboard.md`
  - `post-attachments.md`
  - `post-drafts-publish.md`
  - `M2-5-PST-02-api-contract.md`
- **Subfolders:** `search/` (3 files) and `evidence/` (17 screenshots and JSON files).
- **Naming:** files follow no single scheme. There are feature names, ticket IDs and one ADR prefix, and only one `adr-` record.

---

## Part 2: Frontend architecture (`apps/web/src`)

### 2.1 Layout [V]

```
src/
  app/          App Router routes (each data page has loading.tsx)
  components/   app (56), auth (~30), org (8), settings (11), landing (6), account (3),
                alerts (3), notifications (3), create (2), profile (1), ui (2), health-status.tsx
  lib/          api (31 modules + index.ts), posts, profile, validation, autofill, pdf, image,
                org, notifications, alerts/ (+ alerts.ts), loose: age, legal, navigation,
                post-auth, preferences, text, usePullToRefresh
  hooks/        useOtpTimer.ts only
  assets/       (imported by app/)
```

### 2.2 Routes [V]

| Area | Routes |
|---|---|
| Auth | `login`, `signup`, `otp`, `forgot-password`, `reset-password`, `google/confirm`, `welcome` |
| Member app | `feed`, `create`, `post/[id]`, `profile/[username]`, `profile-setup` (14 files), `network`, `notifications`, `search`, `settings`, `wallet`, `account` |
| Public | `company/[slug]`, `institution/[slug]`, `privacy`, `terms`, `unsubscribe` |
| Organisation (32 files) | `org/` → dashboard, drafts, landing, login, people, posts, profile-setup, profile, settings/account, settings/security, signup, verification, welcome |
| Server | `api/health/route.ts` |

### 2.3 How the web app is organised today [V]

- **The organising rule is by type, not by feature.** Data access lives in `lib/api/<area>.ts`, UI in `components/<area>`, and pages in `app/<route>`. One feature, for example posts, is spread across all of these:
  - `app/feed`, `app/post`, `app/create`
  - `components/app/PostCard*`, `PostModal`, `PostDetailPanel`, `CommentThread`, `FeedList`
  - `components/create`
  - `lib/posts`
  - `lib/api/posts.ts`, `posts.types.ts`, `feed.ts`, `engagement.ts`
- **`components/app` (56 files) is a catch-all:**
  - The shell: `AppShell`, `UserMenu`, `NotificationBell`, `MessagesMenu`.
  - Posts.
  - Profile: `ProfilePanel`, `ProfileEditor`, `ProfileDrawer`, `CoverPicker`, `CertificationsEditor`, `ExportResumeDialog`, `ResumeTemplatePreview`.
  - Network: `ConnectButton`, `FollowButton`, `MoreMenu`.
  - Search: `SiteSearch`, `SearchSuggestions`.
  - Skeletons, an icon map (`icons.ts`) and hooks (`useMe.ts`, `useSessionKeepAlive.ts`, `profileEvents.ts`).
- **Hooks live in three places:** `hooks/`, `components/app/use*.ts`, and `lib/usePullToRefresh.ts`.
- **Shared UI is imported from inside a route folder.** `@/app/profile-setup/ui`, `constants`, `StepBackground` and `StepSkills` are imported by:
  - `components/app/ProfileEditor.tsx`
  - `components/app/CertificationsEditor.tsx`
  - `components/account/ContactDialog.tsx`
  - `components/account/PrivacySection.tsx`
  - `app/org/profile-setup/page.tsx`

  So a route folder is acting as a component library.
- **The design system is thin.** `components/ui` holds only `Select` and `Skeleton`. Buttons, dialogs and menus are written per feature.

### 2.4 Web counterpart of each backend area [V]

| Backend controller(s) | Web `lib/api` module(s) | Web routes |
|---|---|---|
| `auth`, `org-auth`, `google-auth`, `session-activity` | auth, session, loginActivity | login, signup, otp, google, org/login, org/signup, settings |
| `account` | account | account, settings |
| `profile` | profile | profile, profile-setup |
| `posts/*`, `post/drafts`, `post/attachments` | posts, feed, engagement, drafts, attachments | feed, post, create, org/posts, org/drafts |
| `relationships`, `org-follow`, `people` | relationships, people | network, search |
| `notifications` (+ Socket.IO gateway) | notifications | notifications, bell |
| `alerts` | alerts | settings (alerts) |
| `organisation/*`, `affiliations`, `org-people` | org, affiliations | org/*, company, institution |
| `platform` | platform | (admin flows) |
| `health` | health | `api/health` |

The module names in the web column were read from `lib/api` filenames. [?] Not every route→module edge was traced call by call.

---

## Part 3: Backend architecture (`services/identity-access/src`)

### 3.1 Nest modules [V]

- **Imported by `AppModule`:** Account, Affiliations, Alerts, Audit, Auth, Config, Notifications, Observe, Organisation, People, Platform, **Post**, **Posts**, Prisma, Profile, RateLimit, Redis, Relationships.
- **Imported only by other modules:** Session (under auth), Mail, Otp, Storage, Geo (uncommitted).
- **Folders with no module:** `common`, `media`, `mongo`, `generated`.

### 3.2 Controllers (25) [V]

| Folder | Controllers |
|---|---|
| `src/` (root) | app |
| account | account |
| affiliations | affiliations, org-people |
| alerts | alerts |
| auth | auth, org-auth, google/google-auth, session/session-activity |
| health | health |
| notifications | notifications |
| organisation | org-dashboard, org-verification, organisation-profile, pages |
| people | people |
| platform | platform |
| post | attachments/post-attachments, **drafts/posts.controller.ts** |
| posts | feed, **posts.controller.ts**, profile-stats |
| profile | profile |
| relationships | relationships, org-follow |

### 3.3 The `post/` vs `posts/` split [V]

| `post/` (module `PostModule`) | `posts/` (module `PostsModule`) |
|---|---|
| `drafts/posts.controller.ts`, `posts.service.ts`, `dto/draft.dto.ts` | `posts.controller.ts`, `posts.service.ts` |
| `attachments/*`: access, cleanup, policy, rate-limit guard, upload cleanup | `feed.controller.ts`, `feed.service.ts`, `engagement.service.ts`, `activity.service.ts` |
| `post-types.ts` | `post-types.constants.ts` |
| | `profile-stats.controller.ts`, `signup-credits.ts` |

- **These are one domain, split by when each part was written,** not by any boundary.
- **Two files share a name:** `posts.controller.ts` and `posts.service.ts` exist in both modules.
- **The post-type definitions exist twice.** `posts/` imports from `post/` (one-way, no cycle).
- **`signup-credits.ts` is in the wrong place.** It is about credits, not posts, and `auth` imports it (see 9.2).

### 3.4 Background work, in-process [V]

| Worker or sweep | File |
|---|---|
| Alert matcher | `alerts/alert-worker.service.ts` |
| Email outbox sender | `mail/mail-worker.service.ts` (+ `email-outbox.service.ts`) |
| Org follower fan-out | `relationships/org-fanout-worker.service.ts` |
| Notification retention | `notifications/notification-retention.service.ts` |
| Device retention | `auth/session/device-retention.service.ts` |
| Attachment cleanup | `post/attachments/attachment-cleanup.service.ts` |
| Org dashboard live counters | `notifications/dashboard-live.service.ts` |
| Socket.IO push | `notifications/notifications.gateway.ts` |

- **All of these start inside the API process** through `OnModuleInit` timers. There is no separate worker entrypoint.
- **At 100k users** this means every API replica runs every sweep. [?] Whether a lock stops duplicate runs on several replicas was not verified for each worker; check this before scaling past one API container.

### 3.5 Modules that do not exist [V]

These areas were checked so that a module is not assumed because a name suggests one.

- **Messaging / DMs.**
  - Web: only a `MessagesMenu` shell exists.
  - Backend: no module, no tables.
  - Spec: `docs/features/direct-messaging-spec.md`, untracked.
- **Wallet / credits.**
  - Web: an `app/wallet` route exists.
  - Backend: no credits module. `CreditLedger` is written from `post`, `posts` and `organisation`, and `signup-credits.ts` lives in `posts`.
- **Search.**
  - No search engine and no search module. People search runs through `people` (Postgres).
  - `docs/search/` holds design notes. [?] Their implementation status is not confirmed here.
- **Admin console.** Only `platform` (platform-admin RBAC plus endpoints). There is no admin web route.
- **Jobs, events, payments.** No code found.

---

## Part 4: Module ownership matrix

**Columns:**
- **Tables:** the Prisma models that a folder's non-test code reads or writes, found by grep for `prisma.<model>` and `tx.<model>`.
- **Mongo:** MongoDB collections the folder uses.
- **Redis:** Redis key prefixes the folder uses.
- **Workers:** the background workers from 3.4 that live in the folder.
- **Team owner:** [?] not recorded anywhere in the repo.

| Module | Main tables (writes or primary reads) | Mongo | Redis | Workers | Team owner |
|---|---|---|---|---|---|
| auth (+session, rbac, google, registration) | User, UserDevice, Institution, Organization, OrgMember | none | `session:`, `trusted:`, `oauth:` | device retention | [?] |
| otp | none | none | `otp:` | none | [?] |
| account | **Touches nearly every table** (deletion and export) | notifications | `account:` | none | [?] |
| profile | User, UserEducation, UserEmployment, UserResume | none | (redis via storage and cache) | none | [?] |
| post | Post, PostAttachment, CreditLedger, AlertMatchJob, OrgFanoutJob | none | (rate limit) | attachment cleanup | [?] |
| posts | Post, PostLike, PostComment, PostReshare, CreditLedger, UserConnection (reads) | none | none | none | [?] |
| relationships | UserConnection, OrgFollow, OrgFanoutJob | none | `invites:`, `suggestions:` | org fan-out | [?] |
| people | User, UserConnection (reads) | none | (rate limit) | none | [?] |
| notifications | NotificationPreference, OrgMember (reads) | **notifications** | `notif:`, `digest:`, `unsubscribe-digest:` | retention, dashboard live, gateway | [?] |
| alerts | NotificationRule, NotificationRuleAnchor, AlertMatch, AlertMatchJob | none | yes | alert matcher | [?] |
| mail | EmailOutbox | none | none | outbox sender | [?] |
| organisation | Organization, Institution, OrgMember, AccountStats, CreditLedger | none | `organization:` | none | [?] |
| affiliations | OrgAffiliation, AffiliationRemoval, AccountStats | none | yes | none | [?] |
| platform | PlatformAdmin, Institution, Organization | none | none | none | [?] |
| audit | AuditLog | none | none | none | [?] |
| rate-limit | none | none | `rate:` | none | [?] |
| storage, media | none (object storage, upload guard) | none | none | none | [?] |
| geo (uncommitted) | none (offline mmdb) | none | none | none | [?] |

**Notes on the matrix:**

- **The Redis column is inferred** from key-prefix literals in the code and the folders that use them. [?] An exact prefix→module map needs a trace of each call.
- **`PostStats` has no Prisma-client caller.** [?] It is probably maintained by raw SQL or a trigger in a migration; check before moving or dropping it.
- **`User` is touched from 12 folders.** No module owns it: every module reads and writes it directly through `PrismaService`.

---

## Part 5: Database ownership

### 5.1 PostgreSQL (system of record) [V]

- **One schema, one Prisma client.** The client is generated into `src/generated`, and `PrismaModule` is shared.
- **33 models in 53 migrations.**
- **Grouped by domain:**
  - **Identity:** User, UserDevice, PlatformAdmin
  - **Profile:** UserEducation, UserEmployment, UserResume
  - **Organisations:** Organization, OrgMember, Institution, InstitutionMember, InstitutionDepartment, RecognisedInstitution, OrgAffiliation, AffiliationRemoval
  - **Content:** Post, PostAttachment, PostLike, PostReshare, PostComment, PostStats
  - **Graph:** UserConnection, OrgFollow
  - **Credits:** CreditLedger
  - **Alerts:** NotificationRule, NotificationRuleAnchor, NotificationPreference, AlertMatch, AlertMatchJob, OrgFanoutJob
  - **Mail:** EmailOutbox
  - **Stats:** AccountStats, AccountDailyStats
  - **Audit:** AuditLog
- **No table has a single owning module** (Part 4). Ownership exists by convention only.
- **Consequence for any split into services:** the schema would have to be divided first. Today a module boundary is not a data boundary.

### 5.2 MongoDB [V]

- **One collection: `notifications`.** It is written and read only through `notifications/notification.store.ts`, over the connection in `mongo/mongo.client.ts`. The reason is recorded in `docs/adr/0001-notification-store.md`.
- **`account` also reaches it** through the store, for deletion.
- **Clean ownership.** This is the only store in the repo with a single owner.

### 5.3 Redis [V]

- **Shared client:** `redis/redis.provider.ts`.
- **18 files use it,** in these folders: account, alerts, auth/session, auth/google, notifications (cache and gateway adapter), otp, rate-limit, relationships.
- **Prefixes in use:** `rate:`, `otp:`, `notif:`, `session:`, `trusted:`, `suggestions:`, `invites:`, `digest:`, `unsubscribe-digest:`, `oauth:`, `account:`, `organization:`, `wallet:`, `user:`, `roles:`, `place:`, `near:`, `emit:`.
- **The prefixes are string literals spread across files.** There is no central key registry, so two modules can collide on a prefix without anything flagging it.

---

## Part 6: Shared code

| What | Where now | Issue |
|---|---|---|
| Backend helpers | `src/common/`: `age`, `cors-origins`, `keyset-cursor` | Fine, but small. `keyset-cursor` is the only paging helper, and some list code may still build cursors locally. [?] |
| Web↔API contract constants | Duplicated by hand. `lib/api/loginActivity.ts` `SESSION_POLICY` is commented "Keep the two in step" with `session.constants.ts`. Post types: `post/post-types.ts`, `posts/post-types.constants.ts` and `apps/web/docs/post-types-reference.md`. Age rules: `apps/web/src/lib/age.ts` vs `src/common/age.ts`. | Drift risk: three copies of the post types and two of the age and session rules. |
| API response types | Hand-written in `lib/api/*.ts` and `posts.types.ts` | Nothing is generated from the Nest DTOs, so a renamed field fails at runtime, not at build. |
| Web UI primitives | `components/ui` (2 files) plus route-folder `app/profile-setup/ui` | Two homes for shared UI. |

There is **no `packages/` or shared workspace** [V]. The root `package.json` has no `workspaces`.

---

## Part 7: Naming conventions observed [V]

| Area | Convention | Exceptions |
|---|---|---|
| Backend files | kebab-case plus a Nest suffix (`*.service.ts`, `*.controller.ts`, `*.module.ts`, `*.dto.ts`, `*.spec.ts`) | `post/drafts/posts.controller.ts` (the folder says drafts, the file says posts) |
| Backend folders | Mostly plural domain nouns (`posts`, `relationships`, `notifications`, `alerts`) | `post` (singular), `organisation` (British) vs Prisma `Organization` (US) vs web `org` |
| Web components | PascalCase `.tsx` | `health-status.tsx` |
| Web lib | camelCase (`loginActivity.ts`, `usePullToRefresh.ts`) | kebab-case `post-auth.ts`, `extract-text.ts`, `extract-document.ts`, `posts.types.ts` |
| Web hooks | `useX.ts` | Spread over three folders |
| Docs | No scheme: feature names, ticket IDs (`M2-5-PST-02-…`), one `adr-` | |
| Quotes | API: single quotes (Prettier) | Web files mix single and double quotes (`ProfileEditor.tsx` uses double) |

---

## Part 8: Documentation standard

### 8.1 Today [V]

- **One README in the repo:** the root `README.md`.
- **No README in** `apps/web`, `services/identity-access`, or any module folder.
- **Module knowledge lives in:** long header comments (often good: for example, `next.config.mjs` and `loginActivity.ts`), feature docs in `/docs`, and `AGENTS.md`.

### 8.2 Proposed standard [P]

**Project-level files:**

| File | Purpose |
|---|---|
| `README.md` (root) | What I2HUB is, the layout, how to run, links |
| `docs/architecture/overview.md` | Containers, data stores, request flow, workers |
| `docs/architecture/module-map.md` | The Part 4 matrix, kept current |
| `docs/adr/NNNN-title.md` | One numbered decision record each. Move `adr-notification-store.md` here as `0001`. |
| `docs/features/<feature>.md` | The current feature docs, renamed by feature, not ticket |
| `docs/runbooks/` | `deployment-rollback.md`, staging security audit |
| `apps/web/README.md`, `services/identity-access/README.md` | Run, test, env vars, folder layout |

**A README in each meaningful folder:** each backend module (`auth/`, `posts/`, `notifications/`, …) and each web feature folder. Keep it to six headings:

1. Purpose (one paragraph).
2. Public surface (routes, exported services).
3. Data owned (tables, collections, key prefixes).
4. Workers or jobs.
5. Depends on.
6. Privacy and retention notes, as `AGENTS.md` requires.

Leaf folders such as `dto/` and `ui/` don't need one.

---

## Part 9: Dependency and circular analysis

Method: a scratch script built the runtime import graph from `.ts`/`.tsx` sources. It excluded tests, `.d.ts` files and `import type`, and resolved relative and `@/` imports. It then ran Tarjan's strongly-connected-components algorithm.

### 9.1 File-level runtime cycles [V]

| App | Files | Cycles |
|---|---|---|
| API | 196 | **0** |
| Web | 251 | **1**: `lib/api/feed.ts` ↔ `lib/api/engagement.ts` (`feed` imports `parseStats`; `engagement` imports `FEED_ROUTE` and `parsePost`) |

The web cycle works today because neither import runs at module top level. It breaks the first time one does. To fix it, move `parsePost`, `parseStats` and `FEED_ROUTE` into a shared `lib/api/posts.parse.ts`.

No `forwardRef` exists in the API [V], so Nest needs none.

### 9.2 Folder-level two-way dependencies [V]

**API: all three involve `auth`.**

| Pair | auth → other | other → auth | Fix |
|---|---|---|---|
| auth ↔ notifications | `auth.module` imports `NotificationsModule`. `session-eviction.notifier` and `sign-in-device.service` call `NotificationsService`. | Guards, decorators and `SessionModule` | auth emits an event, or notifications exposes a small interface. The guards stay where they are. |
| auth ↔ posts | `registration.service` and `google-auth.service` import `posts/signup-credits` | Guards, decorators | Move `signup-credits` to a credits module |
| auth ↔ organisation | `org-registration.service` imports `organisation/slug` | Guards, decorators | Move `slug` to `common/` |

**The underlying problem:** `auth` is two things.

- **Infrastructure** that every module needs: session guards, RBAC decorators, cookie utilities.
- **A feature** that needs other modules: registration and sign-in notifications.

Splitting `auth/session` and `auth/rbac` into a shared `security` (or `auth-core`) module removes all three loops.

**Web:**

| Pair | Cause |
|---|---|
| `app/profile-setup` ↔ `components/app` | `ProfileEditor` imports route-folder `ui`, `constants` and Step components |
| `components/account` ↔ `components/app`, `components/account` ↔ `components/settings` | Account UI and settings UI share pieces both ways |
| `components/app` ↔ `components/org` | Post cards and org widgets reuse each other |
| `lib/api` ↔ `lib/posts`, `lib/api` ↔ `lib/profile` | Domain helpers parse API shapes, and the API modules import the helpers back |

### 9.3 Unused code [U]

The tool found no runtime importer for any of these, and the string search was repeated to include dynamic `import()`.

| File | Note |
|---|---|
| `apps/web/src/components/auth/AuthCard.tsx` | No importer |
| `apps/web/src/components/auth/AuthVisual.tsx` | Only `AuthCard` imports it |
| `apps/web/src/components/health-status.tsx` | No importer |
| `apps/web/src/components/settings/SectionVisibilityCard.tsx` | No importer. Section visibility is browser-only today, a known privacy gap. |
| `apps/web/src/lib/post-auth.ts` | The only matches are comments |
| `apps/web/src/lib/api/index.ts` | A barrel that only one test imports. Every other file imports `lib/api/<module>` directly. |

**Look unused but are used:**
- `LottiePlayer.tsx`: dynamic import from `AuthAnimation`.
- `lib/pdf/extract-text.ts`: dynamic import from `autofill/extract-document`.
- `profile/resume/pdf-parse.d.ts`: an ambient type declaration.

**API:** no unreferenced runtime file found.

### 9.4 Duplicates [V]

- `post/` vs `posts/`: Part 3.3.
- Post types defined three times: Part 6.
- Web `lib/alerts.ts` and `lib/alerts/modal.ts`: a file and a folder with the same name.
- Web hooks in three folders: Part 2.3.

---

## Part 10: Test and build structure [V]

| | Web | API |
|---|---|---|
| Tests | 109 `*.test.ts(x)`, colocated | 103 `*.spec.ts`, colocated, plus `test/` (e2e config, global setup and teardown, DB env, fixtures) |
| Runner | Jest + jsdom, `@/` mapper | Jest on ESM (`--experimental-vm-modules`). `test:e2e` uses `test/jest-e2e.json`. |
| Lint and types | `next lint`, `tsc --noEmit` | `oxlint src/ test/`, `nest build` |
| Build | `next build` → standalone; Docker multi-stage, context `apps/web` | `nest build` → `dist/`; Docker multi-stage, context `services/identity-access`, runs `prisma generate`, fetches the GeoIP DB (uncommitted change) |
| CI (`ci.yml`) | `working-directory: apps/web` (6 places), cache on `apps/web/package-lock.json` | `working-directory: services/identity-access` (11 places), with Postgres, Redis and Mongo service containers |
| Deploy (`deploy.yml`) | Builds and pushes the web image, then `docker compose -f docker-compose.staging.yml pull/run/up` over SSH | Builds the API image and runs migrations with `compose run` |

**Path coupling to watch in any move:**

| Location | References |
|---|---|
| `ci.yml` | about 20 |
| `deploy.yml` | 2 |
| `docker-compose.yml` build contexts | 2 |
| Root `package.json` | 1 script line naming both apps |
| `scripts/preflight-dev.mjs` | 1 |
| `next.config.mjs` | `outputFileTracingRoot` |
| `prisma.config.ts` | Generated client path |

---

## Part 11: Target structure

### 11.1 Root: `Frontend/` + `Backend/` [P, decided 13 Nov 2026]

**The move:**

| Today | After |
|---|---|
| `apps/web/` | `Frontend/` (the Next.js app sits directly in it: `Frontend/src`, `Frontend/package.json`, `Frontend/Dockerfile`) |
| `services/identity-access/` | `Backend/` (the NestJS app sits directly in it: `Backend/src`, `Backend/prisma`, `Backend/Dockerfile`) |
| `apps/`, `services/` | Removed once empty |

**Rules for the rename:**

1. **Exact casing everywhere: `Frontend` and `Backend`.** Windows ignores case but Linux CI and Docker do not. A single `frontend/` in a workflow passes locally and fails in CI. Add a CI grep step that fails on any `apps/web` or `services/identity-access` left over.
2. **The folder moves, not the service name.** Many runtime names don't depend on the folder:
   - the compose service and container (`identity-access`, `i2hub-identity-access`)
   - the image name in the registry
   - the Caddy upstream (`identity-access:4000`)
   - `API_URL=http://identity-access:4000`
   - the health payload `service: 'identity-access'`
   - `OBSERVE_SERVICE_ID`
   - the npm package name

   Renaming any of these changes the running staging stack and the health contract, so keep them for this move. A later, separate change can rename them to `api`.
3. **`git mv` only, in a commit with no content edits,** then the path fixes in a second commit. This keeps `git blame` and `git log --follow`.
4. **One PR, one CI run, one staging deploy,** done when no branch has open work under the old paths.

**What the move touches (read from `git grep`, 13 Nov 2026):**

| File | Lines | What changes |
|---|---|---|
| `.github/workflows/ci.yml` | 18 | `working-directory` ×16, `cache-dependency-path` ×2 |
| `.github/workflows/deploy.yml` | 2 path lines | `working-directory` ×2. Its 6 image and service names stay (rule 2). |
| `docker-compose.yml` | 4 path lines | `build.context` ×2, bind mounts `./services/identity-access:/app`, `./apps/web:/app`. Service and image names stay. |
| `docker-compose.staging.yml` | 0 path lines | Service names only, which stay |
| `package.json` (root) | 1 | `npm --prefix services/identity-access` / `apps/web` in `dev` |
| `scripts/ensure-deps.mjs` | 1 | `join(root, 'services', 'identity-access')`, and the web path next to it |
| `scripts/preflight-dev.mjs` | 2 | the `.env` existence check and warning text |
| `.gitignore` | 2 | `services/identity-access/var/`, `services/identity-access/src/generated/` |
| `Backend/src/auth/session/jwt.config.spec.ts` | 1 | `path.resolve(process.cwd(), '..', '..')` climbs two levels to reach the repo root and `docker-compose.yml`. `Backend/` is one level deep, so this must become `'..'`. Otherwise the spec fails in CI. It is the only file found that climbs to the root by depth. |
| `Frontend/next.config.mjs` | comments only | `outputFileTracingRoot` is computed from the file's own folder, so it keeps working |
| `.env.example`, `Frontend/.env.example` | 8 | paths in comments and instructions |
| Comments in source | about 12 | `loginActivity.ts`, `post-attachments.ts`, `posts/types.ts`, `check-health.mjs`, `storage.module.ts`, `profile.constants.ts`, auth DTOs |
| Docs | about 70 | `README.md`, `AGENTS.md` (Repo conventions), `docs/runbooks/deployment-rollback.md`, `docs/search/*`, `docs/api/backend-changes.md`, `docs/api/M2-5-PST-02-api-contract.md`, `docs/features/post-attachments.md`, others |

**Outside the repo, also to update:**
- Each developer's local `.env` files (they move with the folder; nothing to retype).
- The IDE workspace settings.
- The `.claude/` and `AGENTS.md` instructions that name the old paths.

[?] Not checked: whether the staging server keeps any file under the old paths. The deploy copies only `docker-compose.staging.yml` and runs images, so it probably doesn't.

**Still recommended:** `packages/contracts`, or a root `Shared/` folder to match the new casing, for the shared constants and types (Part 6, F1).

**Follow-on question for A2:** with `Backend/` holding one NestJS app directly, a second backend service (for example messaging) would need either `Backend/<service>/` subfolders, meaning a second move later, or a sibling root. Decide before Phase 1 whether `Backend/` should hold the app directly or `Backend/api/`.

### 11.2 Proposed tree [P]

```
Frontend/                        (was apps/web)
    src/
      app/                       routes only: page.tsx, layout.tsx, loading.tsx, thin wrappers
      features/
        auth/        components/ api/ hooks/ validation/
        feed/        components/ api/            (PostCard, FeedList, PostModal, CommentThread…)
        create-post/ components/ api/ autofill/ pdf/
        profile/     components/ api/ hooks/     (ProfilePanel, ProfileEditor, profile-setup steps & ui)
        network/     components/ api/            (ConnectButton, FollowButton, MoreMenu)
        search/      components/ api/
        notifications/ components/ api/ hooks/
        alerts/      components/ api/
        settings/    components/                 (sessions, privacy, section visibility)
        account/     components/ api/
        org/         components/ api/            (dashboard, people, verification)
        wallet/      components/ api/
      shared/
        ui/          Select, Skeleton, Button, Dialog, Menu, icons
        layout/      AppShell, UserMenu, NotificationBell, MessagesMenu, PageSkeletons
        api/         client.ts, parse helpers
        hooks/       useMe, useSessionKeepAlive, usePullToRefresh, useOtpTimer
        lib/         age, text, legal, navigation, preferences, image
Backend/                         (was services/identity-access; compose service name stays identity-access)
    prisma/
    test/
    src/
      core/          prisma, redis, mongo, storage, media, mail, audit, rate-limit, health, common, geo
      security/      session, rbac, cookie utils (from auth/session + auth/rbac)
      modules/
        auth/        sign-in, registration, google, otp
        account/  profile/  people/  relationships/  organisation/  affiliations/  platform/
        posts/       drafts/ attachments/ feed/ engagement/ activity/ stats/   (post + posts merged)
        credits/     signup-credits, ledger writes
        notifications/  alerts/
      workers/       entrypoint for alert matcher, outbox, fan-out, retention sweeps (optional, see E1)
packages/
  contracts/        session policy, post types, age rules, shared API types (optional, see F1)
docs/
  architecture/ adr/ features/ runbooks/ legal/ security/ evidence/
```

### 11.3 Existing → proposed mapping [P]

| Existing | Proposed | Phase |
|---|---|---|
| `apps/web/` | `Frontend/` | 1 |
| `services/identity-access/` | `Backend/` | 1 |
| `apps/web/docs/`, `apps/web/scripts/`, `apps/web/public/` | `Frontend/docs/` (then moved per Phase 0 row below), `Frontend/scripts/`, `Frontend/public/` | 1 |
| `src/post/drafts/*` | `src/modules/posts/drafts/*` | 3 |
| `src/post/attachments/*` | `src/modules/posts/attachments/*` | 3 |
| `src/post/post-types.ts` + `src/posts/post-types.constants.ts` | `src/modules/posts/post-types.ts` (one file) | 3 |
| `src/posts/feed.*`, `engagement.service.ts`, `activity.service.ts`, `profile-stats.controller.ts` | `src/modules/posts/{feed,engagement,activity,stats}/` | 3 |
| `src/posts/signup-credits.ts` | `src/modules/credits/signup-credits.ts` | 2 |
| `src/organisation/slug.ts` | `src/core/common/slug.ts` | 2 |
| `src/auth/session/`, `src/auth/rbac/` | `src/security/` | 2 |
| `src/{prisma,redis,mongo,storage,media,mail,audit,rate-limit,health,common,geo}` | `src/core/*` | 4 |
| other `src/<module>` | `src/modules/<module>` | 4 |
| Worker services (3.4) | Unchanged location; new `src/workers/main.ts` entrypoint | Optional (E1) |
| `apps/web/src/components/app/{PostCard*,FeedList,PostModal,PostDetailPanel,CommentThread}` | `features/feed/components/` | 4 |
| `components/app/{ProfilePanel,ProfileEditor,ProfileDrawer,CoverPicker,CertificationsEditor,ExportResumeDialog,ResumeTemplatePreview,ActivityLog}` | `features/profile/components/` | 4 |
| `app/profile-setup/{ui,constants,Step*}` | `features/profile/setup/`; `app/profile-setup/page.tsx` stays and imports them | 2 |
| `components/app/{ConnectButton,FollowButton,MoreMenu}` | `features/network/components/` | 4 |
| `components/app/{SiteSearch,SearchSuggestions}` | `features/search/components/` | 4 |
| `components/app/{AppShell,UserMenu,NotificationBell,MessagesMenu,PageSkeletons,icons.ts}` | `shared/layout/`, `shared/ui/` | 4 |
| `components/app/{useMe,useSessionKeepAlive,profileEvents}.ts`, `hooks/useOtpTimer.ts`, `lib/usePullToRefresh.ts` | `shared/hooks/` | 4 |
| `components/{auth,org,settings,account,alerts,notifications,create,landing}` | `features/<same>/components/` | 4 |
| `components/ui/*` | `shared/ui/*` | 4 |
| `lib/api/<area>.ts` | `features/<area>/api/`; `client.ts` → `shared/api/` | 4 |
| `lib/api/feed.ts` + `engagement.ts` shared parsers | `shared/api/posts.parse.ts` (breaks the cycle) | 2 |
| `lib/{posts,profile,org,notifications,alerts,autofill,pdf,validation}` | The matching `features/*` folder | 4 |
| `lib/{age,text,legal,navigation,preferences,image}` | `shared/lib/` | 4 |
| `lib/alerts.ts` + `lib/alerts/modal.ts` | `features/alerts/` (one place) | 4 |
| The 6 files in 9.3 | Delete | 1 |
| `apps/web/docs/post-types-reference.md` | `docs/features/post-types.md` | 0 |
| `docs/adr/0001-notification-store.md` | `docs/adr/0001-notification-store.md` | 0 |
| `docs/runbooks/deployment-rollback.md`, `docs/security/*` | `docs/runbooks/` | 0 |

---

## Part 12: Migration risks and phased plan

### 12.1 Risks

| # | Risk | Severity | Mitigation |
|---|---|---|---|
| R1 | **Uncommitted work on `feature/S6-notifications`** (22 modified files, plus city lookup and the npm audit fixes). A move before they land would conflict with all of it. | High | Commit or land the current work first. Start no move while the working tree is dirty. |
| R2 | **Parallel developers** (for example the posts and uploader work) on the same files, so merge conflicts | High | One phase per PR, announced, merged quickly, done at a quiet point. Rebase open branches straight after. |
| R3 | **`git blame` and history lost** on moved files | Medium | `git mv` only, with no content edits in the same commit as the move |
| R4 | **CI, Docker and deploy paths break silently**, or one wrong-case path (`frontend/`) passes on Windows and fails on Linux | High (the roots are being renamed) | Use the checklist in 11.1, add a CI grep for the old paths, keep the service and image names, and run deploy to staging in the same PR |
| R10 | **Open branches and stashes still use old paths**, so every rebase hits rename conflicts | High | Land or rebase all open work before Phase 1. Git's rename detection handles most files when the move commit carries no content edits. |
| R5 | **Nest DI breaks** when providers move between modules: errors appear at runtime boot, not at compile time | Medium | Boot the API in CI (the e2e boot test exists in `test/`) on every phase |
| R6 | **`PostStats` and raw-SQL triggers** missed when merging `post` and `posts` | Medium | Grep the migrations for `post_stats` before Phase 3 |
| R7 | **Jest `moduleNameMapper`, `tsconfig` paths and the Next standalone tracing root** need updates for new aliases | Low | Add aliases (`@/features/*`, `@/shared/*`) before moving files, so old and new paths both resolve during the transition |
| R8 | **A big-bang move hides behaviour changes** | High | Move-only PRs carry no logic changes; behaviour fixes (cycles, dead code) go in their own PRs |
| R9 | **Low-RAM dev machines**: whole-suite local runs aren't possible | Low | Verify in CI on milestone-2 per the team's workflow |

### 12.2 Phased plan [P]

Each phase is one PR, CI-verified on milestone-2, then merged to development.

| Phase | Content | Code risk |
|---|---|---|
| **0. Docs only** | Move docs into `architecture/`, `adr/`, `features/`, `runbooks/`. Commit this report. App and module READMEs wait for Phase 1, so they're written against the final paths. | None |
| **1. Root rename** | `git mv apps/web Frontend` and `git mv services/identity-access Backend` in a move-only commit. A second commit fixes the paths in the 11.1 checklist and adds the CI grep guard. Add `Frontend/README.md`, `Backend/README.md` and update `README.md` and `AGENTS.md`. Run CI on milestone-2 plus a staging deploy. | Medium (paths only, no logic) |
| **1b. Delete dead code** | Remove the 6 files in 9.3, after a team check that none is planned for imminent use. `SectionVisibilityCard` may be intended for the server-side visibility work, so ask first. | Very low |
| **2. Break the loops** | Web: extract `posts.parse.ts` (the cycle) and move profile-setup shared UI to a non-route folder. API: move `signup-credits` to `credits/` and `slug` to `common/`, and split `security/` out of `auth`, or introduce a notifier interface. | Low to medium |
| **3. Merge `post/` + `posts/`** | One `posts` module with subfolders. Deduplicate post types. Move-only commit, then a dedup commit. | Medium |
| **4. Re-home by feature** | Web `features/` and `shared/`, one feature per PR (start with `network` or `search`, the smallest). API `core/` and `modules/`. | Medium, spread thin |
| **5. Optional** | Rename the runtime service name `identity-access` → `api` (compose, Caddy, image, health payload). Add `packages/contracts`. Add a separate worker entrypoint. | Medium (staging runtime) |

---

## Part 13: Clarification questions

Each question gives why it matters, the choices, a recommendation and the impact.

### A. Root layout

**A1. Should the roots become `Frontend/` + `Backend/`, or stay `apps/` + `services/`?**
- **Decided 13 Nov 2026:** `Frontend/` + `Backend/`. The rename is Phase 1, and the checklist is in 11.1.

**A1b. Should `Backend/` hold the NestJS app directly, or `Backend/api/`?**
- **Why it matters:** a second backend service would otherwise force another move.
- **Choices:**
  - (a) The app directly in `Backend/`.
  - (b) `Backend/api/`.
- **Recommendation:** (a) unless A2 is a firm yes within the next two milestones.
- **Impact:** (b) adds one directory level to every path in the 11.1 checklist.

**A2. Will a second backend service (for example messaging) ever ship separately?**
- **Why it matters:** if yes, `services/` should stay plural and the schema split (5.1) needs planning now.
- **Choices:** yes (when?) / no / unknown.
- **Recommendation:** assume yes for data planning (5.1). For folders, see A1b.
- **Impact:** decides whether table ownership must be enforced, and the `Backend/` layout.

### B. Backend post modules

**B1. Merge `post/` and `posts/` into one `posts` module?**
- **Why it matters:** two modules with same-named controllers and services, and duplicate types.
- **Choices:**
  - (a) Merge.
  - (b) Keep both and rename `post/` → `post-authoring/`.
- **Recommendation:** (a).
- **Impact:** about 40 files move, and the feed, draft and upload routes stay the same.

### C. Web structure

**C1. Organise the web app by feature (`features/*`) or keep it by type (`components/`, `lib/`)?**
- **Why it matters:** `components/app` has 56 mixed files, and one feature spans 4 to 5 folders.
- **Choices:**
  - (a) By feature.
  - (b) By type, but split `components/app`.
- **Recommendation:** (a), done incrementally.
- **Impact:** an import-path change for most files over several PRs.

**C2. Who builds out `shared/ui` (button, dialog, menu)?**
- **Why it matters:** without it, each feature keeps writing its own.
- **Choices:** now / later / never.
- **Recommendation:** later, after Phase 4.
- **Impact:** visual consistency.

### D. Dead code

**D1. May the 6 unused web files be deleted?** In particular, is `SectionVisibilityCard` meant for the server-side visibility work?
- **Choices:**
  - (a) Delete all.
  - (b) Delete all except `SectionVisibilityCard`.
  - (c) Keep all.
- **Recommendation:** (b).
- **Impact:** less noise in search and review.

### E. Workers

**E1. Should background workers run in their own process?**
- **Why it matters:** every API replica runs every sweep at 100k users, and a slow sweep takes CPU from requests.
- **Choices:**
  - (a) Keep in-process, with distributed locks verified.
  - (b) A separate `workers` container from the same image.
- **Recommendation:** (b) before more than one API replica runs.
- **Impact:** one more compose service, and the deploy changes.

### F. Shared contracts

**F1. Add `packages/contracts` (session policy, post types, age rules, API types)?**
- **Why it matters:** the copies maintained by hand (Part 6) drift.
- **Choices:**
  - (a) An npm workspace package.
  - (b) Generate an OpenAPI client from Nest.
  - (c) Keep the copies, plus tests that compare them.
- **Recommendation:** (c) now, (b) later.
- **Impact:** (a) changes the install and Docker build for both apps.

### G. Documentation

**G1. Adopt the README-per-module standard and the docs layout in 8.2?**
- **Choices:** yes / a lighter variant.
- **Recommendation:** yes, starting in Phase 0.
- **Impact:** about 25 short READMEs.

**G2. ADR numbering for future decisions?**
- **Choices:** yes / no.
- **Recommendation:** yes.
- **Impact:** a decision log exists.

### H. Naming

**H1. One spelling for organisation?**
- **Why it matters:** `organisation/` (folder), `Organization` (Prisma) and `org` (web and routes) are all in use.
- **Choices:**
  - (a) British in code folders, keep Prisma as is.
  - (b) Use `org` everywhere in folders.
- **Recommendation:** (a): renaming Prisma models means a migration and is not worth it.
- **Impact:** search and grep become reliable.

**H2. Web file casing for non-components?**
- **Why it matters:** camelCase and kebab-case are mixed today.
- **Choices:** camelCase / kebab-case.
- **Recommendation:** camelCase for `.ts` and PascalCase for components, matching most existing files.
- **Impact:** about 6 renames.

### I. Timing and branches

**I1. When does restructuring start, and on which branch?**
- **Why it matters:** the team rule is no new branches without approval, and `feature/S6-notifications` carries unrelated, uncommitted work.
- **Choices:**
  - (a) After S6 lands, on a branch you approve.
  - (b) On the current branch.
- **Recommendation:** (a).
- **Impact:** avoids mixing a refactor with feature work (R1, R8).

**I2. Can other developers pause merges for a short window during Phases 3 and 4?**
- **Choices:** yes (when?) / no.
- **Recommendation:** yes, with half a day per phase.
- **Impact:** conflict risk (R2).

### J. Ownership

**J1. Who owns each backend module and web feature?**
- **Why it matters:** the matrix in Part 4 has no owner column data. [?]
- **Choices:**
  - (a) A CODEOWNERS file.
  - (b) An owner line in each module README.
  - (c) Both.
- **Recommendation:** (c).
- **Impact:** review routing, and accountability for retention and privacy duties.

**J2. Should one module own each table, with other modules going through its service?**
- **Why it matters:** `User` is written from 12 folders today.
- **Choices:**
  - (a) Enforce it now.
  - (b) Document owners only.
  - (c) Do nothing.
- **Recommendation:** (b) now, (a) before any service split.
- **Impact:** decides how hard a future extraction is.

---

## Part 14: Deliverables

| Deliverable | Status |
|---|---|
| This report, `docs/architecture/repository-structure-discovery.md` | Done. It is the only file this task created. |
| Inventory, frontend and backend maps, ownership matrix, database ownership | Parts 1–5 |
| Shared code, naming, documentation standard | Parts 6–8 |
| Cycle, dependency, unused-code and duplicate analysis | Part 9 |
| Test and build structure, path coupling | Part 10 |
| Target tree and the existing→proposed mapping | Part 11 |
| Risks and phased plan | Part 12 |
| Clarification questions A–J | Part 13 |
| **Not done (out of scope, read-only):** any move, rename, delete, dependency change, config change or commit | Waits on the answers in Part 13 |

**Unverified items to settle before Phase 2:**

1. Who owns each module (J1).
2. How `PostStats` is maintained (R6).
3. The exact Redis prefix→module map.
4. Duplicate-run protection for each worker across replicas (E1).
5. The implementation status of the `docs/search/` designs.
