# I2HUB: Final Repository Structure

| | |
|---|---|
| Date | 13 Nov 2026 |
| Status | **Done (20–21 Nov 2026), with these changes from the plan:** `backend/` is one app (no `backend/apps/*` yet; containers are roles of it), servers live in `infra/{compose,gateway,proxy,server}`, docs in `docs/{adr,api,features,runbooks}`, and every folder has a README (checked in CI). The unused files in §1.5 were deleted. |
| Built on | `repository-structure-discovery.md` (research report, removed 21 Nov 2026; still in git history). That file held the evidence: file counts, import graph, ownership matrix, path-coupling list. |
| Goal | A new developer opens the repo and can tell, from folder names and one README per folder, where any piece of code lives and why |

**Evidence labels**

- **[V]** Verified in code, configuration or git.
- **[U]** Exists but no runtime use found. The check covered dynamic `import()`, Nest module registration, Next.js special files, Dockerfiles, scripts, CI and config.
- **[P]** Proposed.
- **[?]** Unverified. It needs an answer from the team (Part 9).

---

## Final names (decided 14 Nov 2026)

**These names replace any older name used later in this document.**

**The rules behind every name:**
- A name says what the folder holds in plain words. No jargon or abbreviations a newcomer would have to look up (`rbac`, `geo`, `common`), unless the term is universal (`auth`, `otp`, `api`).
- **The frontend feature and the backend module for the same thing share one name,** so `network` is `network` on both sides.
- **Folder names only.** Public API routes (`/api/relationships`, `/api/notification-rules`, `/api/affiliations`…) and Prisma model and table names (`OrgAffiliation`, `org_affiliations`…) **do not change.** Each module's README lists the routes and tables it still uses under their old names.

### Backend `src/modules/` and frontend `src/features/`

| Final name | Was | Holds | Frontend | Backend |
|---|---|---|---|---|
| `auth` | auth | Sign-up, sign-in, password reset, Google sign-in | ✔ | ✔ |
| `account` | account | Account details, deletion, data export, signed-in devices | ✔ | ✔ |
| `profile` | profile + **people** (`/api/people/:username`, `profile-access.ts`) | A person's profile: editing, setup wizard, resume, education, employment, and who may view it | ✔ | ✔ |
| `organisations` | organisation, org | Organisation pages, workspace, dashboard, verification | ✔ | ✔ |
| `institutions` | institution | Colleges and schools as their own pages | ✔ | ✔ |
| **`org-people`** | **affiliations** | Who works or studies at an organisation or institution (the People tab), and removing them | ✔ | ✔ |
| **`network`** | **relationships** | Connections, invitations, follows, blocks, suggestions, org-post fan-out | ✔ | ✔ |
| `posts` | post + posts | A post and everything on it: drafts, attachments, comments, replies, likes | ✔ | ✔ |
| `feed` | posts/feed | The feed list | ✔ | inside `posts/feed` |
| **`create-post`** | **post-composer**, `components/create`, `lib/autofill` | Writing a post: type fields, uploads, autofill from a document, drafts UI | ✔ | (drafts API is in `posts/drafts`) |
| `notifications` | notifications | Inbox, live bell (Socket.IO), notification preferences | ✔ | ✔ |
| **`custom-alerts`** | **alerts** | Alert rules a person sets, matching, history, daily digest | ✔ | ✔ |
| `search` | people/search, SiteSearch | Searching people (and later posts and organisations) | ✔ | ✔ |
| **`wallet`** | **credits** (proposed), `posts/signup-credits` | Credit balance, history, the single owner of ledger writes | ✔ | ✔ |
| `settings` | settings | The settings screens | ✔ | (uses the other modules' APIs) |
| `platform-admin` | platform | Platform staff tools: org verification decisions | reserved | ✔ |
| `messaging` | (none) | Reserved. No code yet. | reserved | reserved |
| `landing`, `legal` | landing, legal | Marketing page; terms and privacy pages | ✔ | n/a |

### Backend `src/security/`

| Final name | Was | Holds |
|---|---|---|
| `session` | auth/session | Sign-in sessions, cookies, trusted devices, session guard |
| **`permissions`** | **auth/rbac** | Roles and permission checks, platform-admin sign-in check |
| `otp` | otp | One-time codes sent by email |

### Backend `src/core/`

| Final name | Was | Holds |
|---|---|---|
| `config` (at `src/config/`) | spread over `*.config.ts`, `common/cors-origins.ts` | Reading and checking environment variables |
| `database` | prisma, mongo | Postgres (Prisma) and MongoDB clients |
| `cache` | redis | Redis client and `keys.ts`, the one list of key prefixes |
| **`file-storage`** | **storage** | Saving and reading uploaded files, malware scan |
| `media` | media | File type, size and zip checks before an upload is accepted (name kept, decided 14 Nov 2026) |
| **`email`** | **mail** | Email sending, outbox, templates |
| **`audit-log`** | **audit** | Writing `audit_log` rows |
| `rate-limit` | rate-limit | Request limits |
| **`ip-location`** | **geo** | City lookup from the shortened IP network |
| `health` | health | `/health` endpoint |
| `observability` | (inside app.module) | Metrics and tracing setup |
| **`utils`** | **common** | Small generic helpers: age, paging cursor, slug |

### Frontend `src/shared/`

| Final name | Was | Holds |
|---|---|---|
| `ui` | components/ui + generic parts of components/app | Buttons, menus, dialogs, skeletons, icons |
| `layout` | AppShell, UserMenu, PageSkeletons | The app frame and navigation |
| **`api-client`** | lib/api/client, api-error, sessionRefresh | The HTTP client, error handling, token refresh |
| **`session`** | useMe, useSessionKeepAlive | The signed-in user, available to every feature |
| `realtime` | (inside notifications) | The Socket.IO connection |
| `hooks`, `utils`, `types`, `validation`, `constants`, `providers` | lib/*, hooks/ | Generic pieces used by 3+ features |

---

## 0. The decision in one page

```
I2HUB/
├── frontend/            Next.js app (was apps/web)
├── backend/             NestJS modular monolith (was services/identity-access)
├── database/            Data documentation, seeds and ops SQL. NOT the Prisma schema (see 4.1)
├── infra/               Staging and production deployment files (compose, Caddy, env templates)
├── scripts/             Repo-level developer scripts only
├── docs/                Architecture, ADRs, feature docs, runbooks, legal, security
├── .github/             CI and deploy workflows (must stay at the root)
├── docker-compose.yml   Local development stack (stays at the root, see 5.2)
├── package.json         Root dev helpers (npm run dev …)
├── README.md
└── AGENTS.md
```

**Changes from the last proposal:**

1. **Lowercase `frontend/` and `backend/`, not `Frontend/` and `Backend/`.** The new brief uses lowercase. Lowercase is also the convention every tool and Linux path expects, and it removes the risk that one capital slips into CI and fails only on Linux.
2. **`database/` does not take the Prisma schema or migrations.** The API Docker image copies `prisma/` from its own build context. `prisma.config.ts` points at `prisma/schema.prisma`, and the deploy runs `prisma migrate deploy` inside the API image. Moving the schema out of `backend/` would mean building the API from the repo root and copying across folders, which is riskier for no gain. `database/` holds the documentation of all three stores, the seeds and the ops SQL.
3. **The Dockerfiles stay inside `frontend/` and `backend/`.** Each app is its own build context. `infra/` holds only what is shipped to a server.

---

## 1. Current repository analysis (summary)

Full evidence is in the discovery report. This is what drives the design.

### 1.1 Current layout and purpose [V]

| Current folder | Purpose |
|---|---|
| `apps/web` | Next.js 15 App Router web app: member, organisation and public pages |
| `services/identity-access` | **The entire backend** (not only identity): 21 Nest modules, 25 controllers, 33 Prisma models, MongoDB notifications, Redis, Socket.IO, 7 in-process workers |
| `deploy/staging` | `Caddyfile`, `.env.example`. The deploy workflow `scp`s these, together with `docker-compose.staging.yml`, to `~/i2hub-staging/` on the VM. |
| `scripts` | Dev preflight, dependency check, one manual SQL file (`grant-credits.sql`) |
| `docs` | 30 files: baselines, feature docs, one ADR, evidence screenshots |
| `.github` | `ci.yml`, `deploy.yml`, templates |

### 1.2 Duplicate or overlapping folders [V]

| Overlap | Detail |
|---|---|
| `backend/apps/post-service/post/` and `backend/apps/feed-service/posts/` | Two modules for one domain. Both contain `posts.controller.ts` and `posts.service.ts`, and the post types are defined twice. |
| Post types, three copies | `post/post-types.ts`, `posts/post-types.constants.ts`, `apps/web/docs/post-types-reference.md`, plus `web lib/posts/types.ts` |
| Web hooks in three places | `hooks/`, `components/app/use*.ts`, `lib/use*.ts`, plus hooks inside `lib/posts`, `lib/org`, `lib/notifications`, `lib/profile` |
| Web alerts | `lib/alerts.ts` and `lib/alerts/modal.ts` |
| Web posts helpers vs API | `lib/posts/api.ts` alongside `lib/api/posts.ts` |
| Fonts | `src/assets/fonts/*` (used) and `src/app/fonts/Geist*.woff` (unused) |
| Email templates | `otp/templates/otp-email.html` and the `otp-email` entry in `mail/email-html.generated.ts`. Only the generated one is read at runtime. |

### 1.3 Files in the wrong place [V]

| File | Why it is wrong |
|---|---|
| `app/profile-setup/{ui.tsx, constants.ts, StepBackground.tsx, StepSkills.tsx, fromSetup.ts, …}` | A route folder used as a component library. `ProfileEditor`, `CertificationsEditor`, `ContactDialog`, `PrivacySection` and the org profile setup page import from it. |
| `components/app/*` (39 non-test files) | Catch-all for the shell, posts, profile, network, search, messaging and hooks |
| `backend/apps/feed-service/posts/signup-credits.ts` | A credits concern, imported by `auth` |
| `backend/apps/organization-service/organisation/slug.ts` | A generic helper, imported by `auth` |
| `backend/apps/search-service/search/search.service.ts` | Search lives in a module called people |
| `backend/libs/mail/digest.service.ts` | The alert/notification digest sits in the transport module. [?] Exact responsibility not traced. |
| `backend/src/{org-schema,post-schema,sql-injection-audit}.spec.ts` | Repo-wide audit tests sitting in the root of `src/` |
| `apps/web/docs/post-types-reference.md` | Documentation inside an app instead of `docs/` |
| `scripts/grant-credits.sql` | Database ops SQL in general scripts |
| `apps/web/src/.next/` | Stray build cache inside `src` (git-ignored) |

### 1.4 Circular dependencies [V]

- **API: no file-level cycle.** There are three folder-level two-way dependencies, all through `auth`: `auth` ↔ `notifications`, `auth` ↔ `posts`, `auth` ↔ `organisation`. The cause is that `auth` holds both the shared guards and RBAC that everyone imports, and sign-up and sign-in features that import other modules.
- **Web: one file cycle,** `lib/api/feed.ts` ↔ `lib/api/engagement.ts`. Several folder-level loops: `components/app` ↔ `app/profile-setup`, `components/app` ↔ `components/org`, `components/account` ↔ `components/settings`, `lib/api` ↔ `lib/posts`, and `lib/api` ↔ `lib/profile`.

### 1.5 Unused or obsolete [U]

These were checked against dynamic imports, Nest registration, Next special files, scripts and config.

| File | Note |
|---|---|
| `frontend` `components/auth/AuthCard.tsx`, `AuthVisual.tsx` | `AuthVisual` is only used by `AuthCard`, and nothing uses `AuthCard` **Deleted 21 Nov 2026.** |
| `components/health-status.tsx` | No importer **Deleted 21 Nov 2026.** |
| `components/settings/SectionVisibilityCard.tsx` | No importer. [?] It may be meant for the server-side section-visibility work. **Deleted 21 Nov 2026.** |
| `lib/post-auth.ts` | Only mentioned in comments |
| `lib/api/index.ts` | Barrel imported by one test only **Deleted 21 Nov 2026.** |
| `app/fonts/GeistVF.woff`, `GeistMonoVF.woff` | No reference. The layout loads fonts from `assets/fonts/fonts.ts`. **Deleted 21 Nov 2026.** |
| `backend` `otp/templates/otp-email.html` | Not read at runtime. [?] It may be the input of the "email design script" named in `email-html.generated.ts`. **That script is not in the repo, so the generated email HTML cannot be regenerated today.** |

These look unused but are used, and must be kept:
- `LottiePlayer.tsx` (dynamic import)
- `lib/pdf/extract-text.ts` (dynamic import)
- `profile/resume/pdf-parse.d.ts` (ambient types)
- `profile/resume/__fixtures__/*` (read by specs)

### 1.6 Missing architectural boundaries

- **No table owner.** `User` is written from 12 backend folders, and modules query each other's tables directly.
- **No shared/infrastructure layer in the backend.** `prisma`, `redis`, `mongo`, `storage`, `mail`, `audit` and `rate-limit` sit beside the domain modules at the same level.
- **No security layer separate from the auth feature** (1.4).
- **The web app has no feature boundary,** so any file can import any other.
- **Background workers run in the API process,** with no worker entrypoint.
- **No central list of Redis key prefixes,** and no generated API types between backend and frontend. Contract constants are copied by hand: session policy, post types, age rules, free-mail domains, profile validation.

### 1.7 Configuration and deployment dependencies [V]

| What | Depends on the path |
|---|---|
| `.github/workflows/ci.yml` | 18 `working-directory` / `cache-dependency-path` lines |
| `.github/workflows/deploy.yml` | 2 `working-directory` lines. `deploy/staging/Caddyfile` in the hash check and the `scp`. `docker-compose.staging.yml` in the `scp` and the remote commands. |
| `docker-compose.yml` | 2 build contexts, 2 bind mounts |
| Root `package.json`, `scripts/ensure-deps.mjs`, `scripts/preflight-dev.mjs` | App folder paths |
| `.gitignore` | `services/identity-access/var/`, `services/identity-access/src/generated/` |
| `backend` `jwt.config.spec.ts` | `path.resolve(cwd, '..', '..')` to reach the repo root. Must become `'..'`. |
| `backend` Dockerfile | `COPY prisma ./prisma`, `prisma.config.ts` (why the schema stays in `backend/`) |
| `frontend` `next.config.mjs` | `outputFileTracingRoot` is computed from its own folder, so it is safe |
| **Not path-dependent; keep as is** | Compose service name `identity-access`, container names, image names, Caddy upstream `identity-access:4000`, `API_URL`, health payload `service: 'identity-access'`, `OBSERVE_SERVICE_ID`. Renaming these changes the running staging stack, so it is a separate, later decision (Q3). |

---

## 2. Frontend (`/frontend`)

### 2.1 Answers to the eight questions

**1. `features/` or another architecture?**
Use `features/`, plus `shared/`, plus a thin `app/` for routes. Organising by type (`components/`, `lib/`) is what produced a 39-file `components/app` and features spread over five folders.

Not chosen:
- **Strict Feature-Sliced Design** (layers named entities, widgets and so on): too many concepts for a new developer.
- **Domain packages in a workspace:** extra tooling for one app.

**2. Does each feature get `components/`, `api/`, `hooks/`, `types/`, `utils/`?**
Use the same names, but **only create a subfolder when the feature has files for it.** Never create empty folders.

- **Single files instead of folders:** prefer `types.ts`, `validation.ts` and `utils.ts` over folders until a feature has more than about 3 of them.
- **Fixed names:** `components/`, `api/`, `hooks/`, `types.ts`, `validation.ts`, `utils.ts`.
- **A public entry point:** each feature has an `index.ts` listing what other code may use.

**3. Where do global layouts and navigation live?**
- Next.js layout files stay in `app/` (`app/layout.tsx` and one `layout.tsx` per route group).
- The components they render go in `shared/layout/`: `AppShell`, top bar, `UserMenu`, mobile nav, page skeletons and the org workspace shell.

**4. Where do shared UI components live?**
`shared/ui/`. These are components with no product knowledge: `Button`, `IconButton`, `Select`, `Skeleton`, `Avatar`, `Popover`, `Dialog`, `Menu`, `Glyph`, `icons`.

A component that knows what a post or a profile is is **not** shared UI. It belongs to its feature.

**5. Where does API client configuration live?**
`shared/api/`: `client.ts` (axios instance, base URL, credentials), `api-error.ts`, `session-refresh.ts`, `public.ts` (unauthenticated client).

Feature API modules (`features/posts/api/…`) import the client from there and hold only their own endpoints and wire types.

**6. How do route folders and features interact?**

Allowed dependency direction:

```
app/  ──▶  features/  ──▶  shared/
```

- **`app/` holds only Next.js files** (`page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `route.ts`). A page reads params, fetches if it is a server component, and renders one feature screen.
- **Route-private pieces** that no other route will ever use may sit in `app/<route>/_components/`. The underscore makes Next.js skip the folder for routing.
- **`features/` never imports from `app/`** (today `components/app` imports `app/profile-setup`).
- **A feature may import another feature only through its `index.ts`.** Anything used by three or more features moves to `shared/`.
- **An ESLint `no-restricted-imports` rule** enforces both rules, so the structure does not erode.

**7. How are organisation and individual interfaces separated?**

- **By route group, not by duplicating features.**
  - `app/(member)/…` has the member shell and session guard.
  - `app/(org)/org/…` has the org workspace shell and org-session guard.
  - Route groups do not change URLs, so `/feed` and `/org/dashboard` stay as they are.
- **Domain features are shared.** Posts, feed, notifications and search serve both audiences, and the audience is a prop or comes from the session hook.
- **Org-only screens have their own feature,** `features/organisation/`: workspace, dashboard, people, verification, org settings, public org page.
- **Institutions get `features/institution/`** for the public institution page, since `/institution/[slug]` is its own route. [?] If institutions are a kind of organisation in the product, merge it into `organisation` (Q8).

**8. How do future messaging and admin fit?**

- **Messaging:** `features/messaging/`, created when the work starts. Today's `MessagesMenu` shell moves there. Routes go in `app/(member)/messages/…`. The realtime socket hook goes in `features/messaging/hooks/`, and the socket connection helper moves to `shared/realtime/`, where notifications already need it.
- **Admin / platform:** `app/(admin)/admin/…` with its own layout and platform-admin guard, plus `features/platform-admin/`. No admin UI exists today [V]. If admin later needs a stricter network boundary (VPN-only, separate domain), split it into its own app. The feature folder makes that a move, not a rewrite.

### 2.2 Recommended frontend tree [P]

```
frontend/
├── README.md                     how to run, test, env vars, folder rules (2.1)
├── Dockerfile, .dockerignore
├── next.config.mjs, tailwind.config.ts, postcss.config.mjs, tsconfig.json
├── jest.config.js, jest.setup.ts, .eslintrc.json, .prettierrc
├── .env.example
├── public/                       static files served as-is (lottie/, email images, logos)
├── scripts/
│   └── check-health.mjs
├── test/                         test-only helpers: render utils, API mocks, fixtures
└── src/
    ├── app/                      ROUTES ONLY
    │   ├── layout.tsx            root html, fonts, providers
    │   ├── globals.css           design tokens + base styles
    │   ├── icon.png, apple-icon.png, favicon.ico
    │   ├── api/health/route.ts
    │   ├── (public)/             landing, privacy, terms, unsubscribe, company/[slug], institution/[slug]
    │   ├── (auth)/               login, signup, otp, forgot-password, reset-password, google/confirm, welcome
    │   ├── (member)/             layout.tsx = member shell + guard
    │   │   ├── feed/  post/[id]/  create/  profile/[username]/  profile-setup/
    │   │   ├── network/  notifications/  search/  wallet/  settings/  account/
    │   │   └── messages/         (future)
    │   ├── (org)/org/            layout.tsx = org workspace shell + guard
    │   │   └── dashboard/ drafts/ posts/ people/ profile/ profile-setup/ settings/ verification/
    │   │       login/ signup/ welcome/ landing/   (these four may sit in (auth)/(public); see note)
    │   └── (admin)/admin/        (future)
    │
    ├── features/
    │   ├── auth/                 login, signup (individual + org), OTP, password reset, Google
    │   │   ├── components/       LoginForm, OrgLoginForm, IndividualSignupForm, OrgSignupForm, OtpView, OtpInput,
    │   │   │                     ForgotPasswordForm, ResetPasswordForm, GoogleConfirmForm, GoogleSignupButton,
    │   │   │                     AuthSplitShell, SignupShell, AuthField, AuthHeading, AuthAnimation, LottiePlayer,
    │   │   │                     ThemedIllustration, MeshBackground, LoginHero, WelcomeHero, AccountTypeSwitch, BrandName
    │   │   ├── api/              auth.ts, session-activity.ts
    │   │   ├── hooks/            use-otp-timer → useOtpTimer.ts
    │   │   └── validation.ts     (from lib/validation/auth.ts + signup.ts)
    │   ├── profile/              view + edit a person's profile, resume, certifications, privacy of sections
    │   │   ├── components/       ProfilePanel, ProfileEditor, ProfileDrawer, CoverPicker, CertificationsEditor,
    │   │   │                     ExportResumeDialog, ResumeTemplatePreview, ActivityLog, PagePicker
    │   │   ├── setup/            the profile-setup wizard: StepAbout, StepBackground, StepSkills, ResumeUpload,
    │   │   │                     MonthYearField, ProfilePreview, ui.tsx, constants.ts, skill-catalog.ts, from-setup.ts
    │   │   ├── resume/           resume.ts, resume-pdf.ts, apply-resume.ts
    │   │   ├── api/              profile-setup.ts, privacy.ts, activity.ts
    │   │   ├── hooks/            usePrivacySettings.ts, profile-events.ts
    │   │   ├── validation.ts     (lib/validation/profileSetup.ts)
    │   │   └── utils/            entries.ts, persona.ts, cover.ts, certifications.ts, section-visibility.ts
    │   ├── posts/                a post as a thing: card, detail, comments, engagement, attachments display
    │   │   ├── components/       PostCard, PostCardTabs, PostDetailPanel, PostModal, PostAuthorsDrawer, CodeDocumentHub
    │   │   ├── comments/         CommentThread (+ replies)
    │   │   ├── engagement/       EngagementBar, like/reshare logic
    │   │   ├── attachments/      attachment display + download rules
    │   │   ├── api/              posts.ts, engagement.ts, post-attachments.ts, parse.ts (breaks the feed↔engagement cycle)
    │   │   ├── types.ts          (lib/posts/types.ts + lib/api/posts.types.ts, one file)
    │   │   └── utils/            credits.ts, nda.ts
    │   ├── feed/                 the published feed list
    │   │   ├── components/       FeedList, FeedSkeleton, PullToRefreshIndicator
    │   │   ├── api/              feed.ts
    │   │   └── hooks/            usePublishedFeed.ts, usePullToRefresh.ts
    │   ├── post-composer/        creating and editing a post (drafts, type fields, uploads, autofill)
    │   │   ├── components/       TypeFields, AttachmentUploader, PostButton
    │   │   ├── api/              drafts.ts
    │   │   ├── hooks/            useDrafts.ts
    │   │   ├── autofill/         autofill.ts, extract-document.ts, fields.ts, pdf/extract-text.ts, pdf/summary.ts
    │   │   └── validation.ts     (post-form.ts, post-schema.ts)
    │   ├── network/              connections, follows, invitations
    │   │   ├── components/       ConnectButton, FollowButton, MoreMenu
    │   │   └── api/              network.ts
    │   ├── search/               site search + people search
    │   │   ├── components/       SiteSearch, SearchSuggestions
    │   │   └── api/              people.ts
    │   ├── organisation/         org workspace, dashboard, people, verification, public org page
    │   │   ├── components/       OrgWorkspace, OrgPage, PublicOrgPage, OrgPostList, OrgFeedCards, OrgImagePicker,
    │   │   │                     PeopleTab, dashboard/LiveWidgets
    │   │   ├── api/              org.ts, org-profile.ts, pages.ts, affiliations.ts
    │   │   ├── hooks/            useDashboardLive.ts
    │   │   ├── validation.ts     (lib/validation/org.ts)
    │   │   └── utils/            preview.ts, settings.ts, status.ts
    │   ├── institution/          public institution page (see Q8)
    │   ├── notifications/
    │   │   ├── components/       NotificationBell, NotificationContent, NotificationGroupRow
    │   │   ├── api/              notifications.ts
    │   │   ├── hooks/            useNotificationsSocket.ts
    │   │   └── utils/            group.ts, notification-config.ts
    │   ├── alerts/               custom alerts
    │   │   ├── components/       AlertsModal, AlertsModalHost, AlertMatches, CustomAlertsCard
    │   │   ├── api/              alerts.ts
    │   │   └── utils/            (lib/alerts.ts + lib/alerts/modal.ts, merged)
    │   ├── wallet/               credits balance and history
    │   │   ├── components/       (from app/wallet/page.tsx inline UI)
    │   │   └── api/              wallet.ts
    │   ├── settings/             settings screens: sessions, preferences, notification prefs, delete account
    │   │   ├── components/       SettingsOverview, SettingsCard, SessionsCard, PreferencesCard,
    │   │   │                     NotificationPreferencesCard, DeleteAccountCard, AccountDetailsTiles
    │   │   ├── api/              login-activity.ts
    │   │   └── utils/            format.ts, security-checks.ts
    │   ├── account/              account details and contact privacy
    │   │   ├── components/       AccountSections, ContactDialog, PrivacySection
    │   │   └── api/              account.ts
    │   ├── landing/              marketing page
    │   │   └── components/       LandingPage, LandingNav, AudienceTabs, EcosystemMap, content.ts, icons.tsx
    │   ├── legal/                LegalPage, LegalBack, legal.ts
    │   ├── messaging/            (future) MessagesMenu moves here
    │   └── platform-admin/       (future)
    │
    ├── shared/
    │   ├── ui/                   Button, IconButton, Select, Skeleton, Avatar, BarPopover, Glyph, icons.ts, Dialog, Menu
    │   ├── layout/               AppShell, UserMenu, PageSkeletons, PreferencesApplier
    │   ├── api/                  client.ts, api-error.ts, session-refresh.ts, public.ts, health.ts
    │   ├── auth/                 useMe.ts, useSessionKeepAlive.ts (session state every feature reads)
    │   ├── realtime/             socket connection helper (notifications now, messaging later)
    │   ├── hooks/                hooks with no product meaning
    │   ├── validation/           rules used by 2+ features (email, phone, URL, age)
    │   ├── types/                cross-feature summaries (UserSummary, OrgSummary, Paged<T>)
    │   └── utils/                age.ts, text.ts, navigation.ts, preferences.ts, image/avatar.ts
    │
    └── assets/
        └── fonts/                fonts.ts + woff2 files
```

**Notes on the tree:**

- **Org auth pages** (`org/login`, `org/signup`, `org/welcome`, `org/landing`) keep their URLs. Whether their files sit under `(org)` or under `(auth)` and `(public)` is a layout choice: they must not get the signed-in org shell. Recommendation: put them under `(auth)/org/…` and `(public)/org/landing`.
- **Comments, likes and attachments** sit inside `posts/` because they never exist without a post. **Media** utilities that are not post-specific (avatar and cover image resizing) go in `shared/utils/image`.
- **Tests stay colocated** (`PostCard.test.tsx` next to `PostCard.tsx`). `frontend/test/` holds only shared test helpers.

### 2.3 What belongs in a feature vs in shared

| Put it in the **feature** when… | Put it in **shared** when… |
|---|---|
| It names a product concept (post, profile, alert, org) | It would make sense in any app (button, popover, date format) |
| Only one or two features use it | Three or more features use it |
| It calls that feature's endpoints | It configures HTTP, sockets or the session for everyone |
| Changing it is a product decision | Changing it is a design-system decision |

---

## 3. Backend (`/backend`)

### 3.1 Layers

```
modules/   ──▶  security/  ──▶  core/
(domain)        (guards, RBAC,   (database clients, cache, storage, mail transport,
                 sessions, OTP)   audit writer, rate limit, config, health, common)
```

- **`core/`** knows nothing about the product. It is plumbing every module needs.
- **`security/`** is the old `auth/session` and `auth/rbac`, plus OTP. Every controller imports its guards. It imports only `core/`. **This alone removes all three `auth` loops.**
- **`modules/`** are product domains. A module may call another module's exported service, but never its tables. Cross-module side effects (send a notification, grant credits) go through the owning module's service or a domain event.

### 3.2 Recommended backend tree [P]

```
backend/
├── README.md
├── Dockerfile, .dockerignore, nest-cli.json, tsconfig*.json, jest.config.ts, oxlint.json, .prettierrc
├── package.json              (name stays "identity-access" until Q3 is decided)
├── .env.example
├── prisma.config.ts
├── prisma/                   STAYS HERE (see 4.1)
│   ├── schema.prisma
│   └── migrations/           53 migrations, never renamed
├── scripts/
│   └── geoip-fetch.mjs
├── test/
│   ├── e2e/                  app.e2e-spec.ts, jest-e2e.json
│   ├── audits/               org-schema, post-schema, sql-injection-audit specs (from src/ root)
│   └── support/              global setup/teardown, DB env, fixtures, session helpers
└── src/
    ├── main.ts               HTTP + Socket.IO entry
    ├── worker.ts             (optional, Q5) background-worker entry, same image, no HTTP
    ├── app.module.ts
    ├── config/               env loading and validation, jwt.config, google.config, cors-origins
    │
    ├── core/
    │   ├── database/
    │   │   ├── postgres/     prisma.module, prisma.service (client generated to src/generated)
    │   │   └── mongo/        mongo.client
    │   ├── cache/            redis.module, redis.provider, keys.ts (ONE registry of every key prefix)
    │   ├── storage/          object-storage, local-object-storage (dev only), malware-scanner
    │   ├── media/            upload-guard, zip-inspection
    │   ├── mail/             mail.service (transport), email-outbox, mail-worker, templates/, inline-images
    │   ├── audit/            audit.module + writer for audit_log
    │   ├── rate-limit/       rate-limit.module, service, guards
    │   ├── geo/              geo-location (offline city lookup)
    │   ├── health/           health.controller, health.service
    │   ├── observability/    @nestjs/observe setup (from app.module)
    │   └── common/           age, keyset-cursor, slug, shared pipes and DTO helpers
    │
    ├── security/
    │   ├── session/          session.service, guards, decorators, cookies, device label/ip, trusted devices,
    │   │                     device-retention worker, session scripts (Lua), constants, types
    │   ├── rbac/             rbac.guard, decorators, service, constants, types, platform-admin-auth
    │   └── otp/              otp.service, provider interface, providers/cpass
    │
    ├── modules/
    │   ├── auth/             sign-in, sign-up, password reset, Google
    │   │   ├── auth.controller, auth.service, org-auth.controller
    │   │   ├── registration/ individual + org registration
    │   │   ├── google/       OAuth client, PKCE, session store
    │   │   ├── sign-in-notices/  session-eviction notifier, sign-in-device notice (call notifications' service)
    │   │   └── dto/
    │   ├── account/          account details, deletion, data export, login activity, active sessions endpoints
    │   ├── profile/          profile steps, cover, privacy, username
    │   │   ├── education/ employment/   (when split out; today in profile.service)
    │   │   └── resume/       parser, text extraction, __fixtures__
    │   ├── organisations/    org profile, pages, dashboard, verification
    │   │   └── institutions/ (see Q8)
    │   ├── affiliations/     affiliations + org-people
    │   ├── posts/            ONE module (merges post/ + posts/)
    │   │   ├── posts.module, posts.controller, posts.service, post-types.ts (single source)
    │   │   ├── drafts/       drafts controller + service + dto
    │   │   ├── attachments/  controller, service, policy, access, cleanup worker, upload rate-limit guard
    │   │   ├── feed/         feed.controller, feed.service, dto
    │   │   ├── comments/     comments + replies (split from engagement/posts services)
    │   │   ├── engagement/   likes, reshares, post stats
    │   │   ├── activity/     activity.service, profile-stats.controller
    │   │   └── dto/
    │   ├── relationships/    connections, invitations, follows, suggestions, org fan-out worker
    │   ├── search/           people search (from people/search.service), future post/org search
    │   ├── people/           public person view and profile-access rules (from people/)
    │   ├── notifications/    store (Mongo), gateway, preferences, cache, retention, dashboard-live
    │   ├── alerts/           rules, parser, conditions, places, matcher, worker, history, digest
    │   ├── credits/          wallet balance, ledger writes, signup credits (from posts/signup-credits)
    │   ├── platform-admin/   platform controller + service
    │   └── messaging/        (future)
    │
    └── generated/            Prisma client (git-ignored, generated)
```

### 3.3 Placement decisions for the evaluated responsibilities

| Responsibility | Placement | Reason |
|---|---|---|
| Core infrastructure | `core/` | No product knowledge |
| Authentication | `modules/auth` | It is a product flow |
| Session management | `security/session` | Every controller needs the guard |
| RBAC and permissions | `security/rbac` | Same reason |
| Account management | `modules/account` | Deletion must reach every table, so it may call every module's delete/export service, never their tables directly |
| User profiles | `modules/profile` | |
| Education, employment | `modules/profile/education`, `employment` | Part of a profile. Split into subfolders when `profile.service` is broken up. |
| Organisations | `modules/organisations` | |
| Institutions | `modules/organisations/institutions` (default) | [?] Q8 |
| Affiliations | `modules/affiliations` | Links people to orgs, with its own tables |
| Posts, feed, drafts, attachments, comments, engagement | Subfolders of `modules/posts` | One aggregate (a post). Separate modules would query the same `posts` table from five places. |
| Connections and relationships | `modules/relationships` | |
| Notifications | `modules/notifications` | The only MongoDB owner |
| Messaging (future) | `modules/messaging` | Own module, own storage decision (an ADR first) |
| Custom alerts | `modules/alerts` | |
| Wallet and credits | `modules/credits` | **A money path:** one service owns the ledger, transaction and idempotency rules (AGENTS.md rule 6). Today ledger rows are written from `post`, `posts` and `organisation` [V]. |
| Search | `modules/search` | Starts with people search, and grows to post and org search or an external engine |
| Audit logs | `core/audit` | A cross-cutting writer every module calls |
| Platform administration | `modules/platform-admin` | |
| Email | `core/mail` (transport, outbox, worker, templates); digest content in `modules/alerts` | Transport is plumbing; what a digest says is a product decision |
| OTP | `security/otp` | Used by auth and account to prove identity |
| Storage | `core/storage` | |
| Redis | `core/cache` + `keys.ts` | One registry stops two modules colliding on a prefix |
| MongoDB | `core/database/mongo` (client); `modules/notifications/notification.store.ts` (the only user) | |
| PostgreSQL | `core/database/postgres` (client); schema in `backend/prisma` | |
| Background workers | Stay in their domain module (the logic belongs to the domain); optional `src/worker.ts` entry starts only workers (Q5) | |
| Config | `src/config` | One place to see every env var the API reads |

---

## 4. Database (`/database`)

### 4.1 Why the schema stays in `backend/prisma` [V]

> **Changed 21 Nov 2026:** the schema and migrations moved to `database/postgres/baseline/`, as the system design asks. The backend image is now built from the repo root (`docker build -f backend/Dockerfile .`), which removes the reason below.

- **The image needs it.** The API Dockerfile runs `COPY prisma ./prisma` and `prisma.config.ts` in both the build and production stages.
- **Install generates from it.** `postinstall: prisma generate` reads it.
- **Migrations run from the image.** The deploy runs `npx prisma migrate deploy` inside the API container.

Moving the schema to a root `database/` would mean either building the API from the repo root, which changes CI, compose and deploy, or copying the schema in at build time, which leaves two copies. Either way the migrations would no longer travel with the code that needs them.

### 4.2 What `/database` holds [P]

```
database/
├── README.md                 the three stores, what each is for, and where its definition lives
├── ownership.md              table → owning backend module (from the discovery matrix), retention rule per table
├── postgres/
│   ├── README.md             "schema and migrations live in backend/prisma; this folder holds data, not structure"
│   ├── seeds/                seed.sql, scale-seed.sql (from backend/prisma/)
│   └── ops/                  grant-credits.sql (from scripts/), any manual staging SQL, each with a header
├── mongo/
│   └── README.md             collections (notifications), indexes and TTL as created by notification.store
└── redis/
    └── README.md             key prefixes, TTLs, owner module (mirrors backend/src/core/cache/keys.ts)
```

When the seeds move, `npm run seed` in `backend/package.json` changes to `--file ../database/postgres/seeds/seed.sql`. That one line is the only code coupling.

---

## 5. Infrastructure, scripts and docs

### 5.1 `/infra` [P]

```
infra/
├── README.md                 environments, how a deploy works, rollback link
└── staging/
    ├── docker-compose.yml    (from root docker-compose.staging.yml)
    ├── Caddyfile             (from deploy/staging/)
    └── .env.example          (from deploy/staging/)
```

- **`deploy.yml` changes in 3 places:** the Caddyfile hash check (line 267) and the `scp` (line 272) take the new source paths.
- **The VM layout `~/i2hub-staging/{docker-compose.staging.yml, Caddyfile}` does not change.** `scp` can keep the remote filename, so nothing on the server moves.
- **A future `infra/production/`** follows the same shape.

### 5.2 Root `docker-compose.yml` stays at the root

`docker compose up` from the repo root is the documented local dev path. `package.json` `dev:docker`, `preflight-dev.mjs` and `jwt.config.spec.ts` also read it there. Only its build contexts and bind mounts change: `./frontend` and `./backend`.

### 5.3 `/scripts`

Keep `ensure-deps.mjs` and `preflight-dev.mjs` (repo-level dev helpers), with paths updated. `grant-credits.sql` moves to `database/postgres/ops/`. App-specific scripts stay in their app (`backend/scripts`, `frontend/scripts`).

### 5.4 `/docs`

```
docs/
├── README.md                 index of everything below
├── architecture/             overview, module map, this file, the discovery report
├── adr/                      0001-notification-store.md, … (numbered decisions)
├── features/                 posts-drafts-publish, post-attachments, post-types, org-dashboard, search, …
├── api/                      M2-5-PST-02-api-contract.md and later contracts
├── runbooks/                 deployment-rollback.md, staging operations
├── engineering-baseline.md   (stays; AGENTS.md links it)
├── legal/                    india-privacy-baseline.md (stays; AGENTS.md links it)
├── security/                 staging-security-audit.md
└── evidence/                 screenshots and JSON (see Q10)
```

---

## 6. Documentation standard

### 6.1 Which folders get a README

- **Required:**
  - The root and every top-level folder.
  - `frontend/web/src/{app,features,shared}`.
  - **Every** `features/<name>/` and `backend/src/modules/<name>/`.
  - `backend/src/{core,security,config}`.
  - `database/{postgres,mongo,redis}`.
- **Not required:** leaf folders whose name says it all (`dto/`, `components/`, `api/`, `hooks/`, `__fixtures__/`).

That is about 45 READMEs, each about 20–40 lines.

### 6.2 README template (modules and features)

```md
# <name>

**Purpose.** One paragraph: what this does for the user and what it does not do.

## Files
| File / folder | What it holds |

## Public surface
Backend: routes (method + path) and the services other modules may call.
Frontend: what index.ts exports.

## Data
Tables / collections / Redis prefixes this owns, and the retention rule for each.

## Background work
Workers or sweeps, how often, and what stops a double run.

## Depends on
Modules / features it calls, and why.

## Privacy
Personal data handled, consent switch, audit_log rows written (AGENTS.md legal rules).
```

---

## 7. Naming rules

| Thing | Rule | Example |
|---|---|---|
| Folders | lowercase kebab-case | `post-composer/`, `platform-admin/` |
| Backend files | kebab-case + Nest role suffix | `feed.service.ts`, `draft.dto.ts`, `org-fanout.worker.ts` |
| Backend workers | `*.worker.ts` (today `*-worker.service.ts`) | `alert-matcher.worker.ts` |
| React components | PascalCase `.tsx`, one component per file, named like the file | `PostCard.tsx` |
| Hooks | `useCamelCase.ts` | `useDrafts.ts` |
| Other frontend `.ts` | kebab-case (matches the backend and the Next.js file conventions) | `session-refresh.ts`, `login-activity.ts` |
| Tests | Next to the file: `.test.ts(x)` (frontend), `.spec.ts` (backend) | |
| Domain spelling | One spelling per concept, in folders, files and URLs (Q7) | `organisation` |
| Docs | kebab-case; ADRs `NNNN-title.md`; no ticket IDs in file names (put them inside) | `docs/api/post-drafts.md` |

---

## 8. Migration plan [P]

| Phase | What | Gate |
|---|---|---|
| **0. Prepare** | Land or rebase all open work. The 22 uncommitted files on `feature/S6-notifications` and everyone's open branches go first. Agree this document and the answers in Part 9. | No open branch touches files that are moving |
| **1. Roots** | `git mv apps/web frontend`, `git mv services/identity-access backend` (move-only commit). Path fixes (1.7 list) and a CI step that fails on any leftover `apps/web` or `services/identity-access` (second commit). Move `deploy/` and the staging compose into `infra/`, seeds and ops SQL into `database/`. | CI green on milestone-2 + staging deploy healthy |
| **2. Delete obsolete** | The 1.5 list, after the team confirms each. | CI |
| **3. Break the loops** | Backend `security/` and `core/` split. Frontend `posts/api/parse.ts` and moving profile setup out of `app/`. | CI + app boot test |
| **4. Merge backend posts** | `post/` + `posts/` → `modules/posts/*` (move commit, then dedup commit) | CI + e2e |
| **5. Frontend features** | One feature per PR, smallest first (network, search, alerts…), ESLint boundary rule last | CI per PR |
| **6. READMEs and docs** | Module READMEs as each module lands in its final place. Docs reshuffle. | Review |
| **7. Optional** | `src/worker.ts`, renaming the runtime service names, shared contract types | Separate decisions |

**Rules for every phase:**
- A move commit carries no logic change.
- One phase is one PR and one CI run.
- No branch is created without approval.
- Nothing is pushed to a shared branch without a go-ahead.

---

## 9. Questions for the team

Each question gives a recommendation; the team chooses.

1. **Root casing.** The last answer was `Frontend/` + `Backend/`, but this brief writes `frontend/` + `backend/`. **Recommend lowercase.** Which one is final?
2. **Schema location.** Keep the Prisma schema and migrations in `backend/prisma` with `database/` for docs, seeds and ops SQL, or move the schema to `database/` and build the API from the repo root? **Recommend the first.**
3. **Runtime names.** When the folder becomes `backend/`, should the compose service, container, image, Caddy upstream and health payload stay `identity-access`, or be renamed to `api`/`backend` in a later change? **Recommend keep now, rename later.**
4. **Section visibility.** *(Answered 21 Nov 2026: deleted as unused; in git history if the work starts.)* Is `SectionVisibilityCard` planned for the server-side section-visibility work, or can it be deleted with the other unused files?
5. **Email design script.** `email-html.generated.ts` says it is produced by an "email design script" that is not in the repo. Who has it? Should it be added to `backend/scripts/`, with `otp/templates/otp-email.html` as its input, or should the generated file become hand-edited source?
6. **Background workers.** Should they get their own entrypoint and container (`src/worker.ts`) before the API runs more than one replica?
7. **Spelling.** `organisation` (folders today), `Organization` (Prisma model), `org` (URLs). **Recommend `organisation` in code folders and keep the Prisma model name.** Agree?
8. **Institutions.** Is an institution a kind of organisation, sharing the workspace, dashboard and verification, or a separate product area? This decides `organisations/institutions` vs a separate module and feature.
9. **Messaging and admin timeline.** Will messaging or an admin UI start within the next two milestones? If so, create their empty modules and READMEs in Phase 6 so the boundaries are agreed early.
10. **`docs/evidence/`.** *(Answered 21 Nov 2026: removed from the folder; in git history.)* Keep the screenshots and JSON in git, or move them to the ticket system or object storage? They grow the repo forever.
11. **Untracked docs.** Should `docs/HANDOFF.md`, `docs/PROJECT_MEMORY.md` and `docs/features/direct-messaging-spec.md` be committed, and where? Suggested: `docs/runbooks/handoff.md` and `docs/features/messaging-spec.md`.
12. **Ownership.** Who owns each backend module and frontend feature? It is recorded in each README and a `CODEOWNERS` file.
13. **Timing.** When can other developers pause merges for Phase 1, and for Phases 4–5? About half a day each.
14. **Branch.** Which branch should this restructuring be done on? Repo rules forbid creating one without approval.
