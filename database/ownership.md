# Data ownership

Which service owns each table and collection. The owner is the only service that
should write it; every other service asks the owner (API) or reacts to its events.
Today all services still run as one program and share one database, so many read
or write each other's tables directly: the last column lists that, from a scan of
the code (21 Nov 2026). Each entry there is a link to replace when the services
are carved out (docs/architecture/system-design.md).

## PostgreSQL (`database/postgres/baseline/schema.prisma`)

| Table | Prisma model | Owner | Also used today by |
|---|---|---|---|
| `platform_admins` | `PlatformAdmin` | admin-service | identity-service (read) |
| `post_comments` | `PostComment` | feed-service | identity-service (write) |
| `post_likes` | `PostLike` | feed-service | identity-service (write) |
| `post_reshares` | `PostReshare` | feed-service | identity-service (write) |
| `post_stats` | `PostStats` | feed-service | - |
| `user_devices` | `UserDevice` | identity-service | - |
| `user_sessions` | `UserSession` | identity-service | - |
| `users` | `User` | identity-service | feed-service (read), libs/mail (read), notification-service (read), organization-service (read), post-service (read), profile-service (read/write), relationship-service (read) |
| `media_assets` | `MediaAsset` | media-service | identity-service (write) |
| `alert_match_jobs` | `AlertMatchJob` | notification-service | identity-service (write), post-service (write) |
| `alert_matches` | `AlertMatch` | notification-service | libs/mail (write) |
| `email_outbox` | `EmailOutbox` | notification-service | identity-service (write), libs/mail (write) |
| `notification_preferences` | `NotificationPreference` | notification-service | identity-service (write) |
| `notification_rule_anchors` | `NotificationRuleAnchor` | notification-service | - |
| `notification_rules` | `NotificationRule` | notification-service | identity-service (write) |
| `account_daily_stats` | `AccountDailyStats` | organization-service | - |
| `account_stats` | `AccountStats` | organization-service | - |
| `affiliation_removals` | `AffiliationRemoval` | organization-service | identity-service (write) |
| `institution_courses` | `InstitutionCourse` | organization-service | - |
| `institution_departments` | `InstitutionDepartment` | organization-service | - |
| `institution_members` | `InstitutionMember` | organization-service | identity-service (read/write), notification-service (read), post-service (read) |
| `institutions` | `Institution` | organization-service | admin-service (read/write), feed-service (read), identity-service (read/write), notification-service (read), post-service (read) |
| `org_affiliations` | `OrgAffiliation` | organization-service | identity-service (write) |
| `org_logos` | `OrgLogo` | organization-service | - |
| `org_members` | `OrgMember` | organization-service | identity-service (read/write), notification-service (read), post-service (read) |
| `organizations` | `Organization` | organization-service | admin-service (read/write), feed-service (read), identity-service (read/write), notification-service (read), post-service (read), relationship-service (read) |
| `recognised_institutions` | `RecognisedInstitution` | organization-service | - |
| `document_access_requests` | `DocumentAccessRequest` | post-service | identity-service (write) |
| `nda_agreements` | `NdaAgreement` | post-service | - |
| `post_applications` | `PostApplication` | post-service | feed-service (read/write), identity-service (write) |
| `post_attachments` | `PostAttachment` | post-service | identity-service (write) |
| `posts` | `Post` | post-service | feed-service (read), identity-service (write), notification-service (read), organization-service (read), relationship-service (read) |
| `user_education` | `UserEducation` | profile-service | identity-service (write), organization-service (read/write), relationship-service (read) |
| `user_employment` | `UserEmployment` | profile-service | identity-service (write), organization-service (read/write), relationship-service (read) |
| `user_resumes` | `UserResume` | profile-service | identity-service (read/write), post-service (read) |
| `org_fanout_jobs` | `OrgFanoutJob` | relationship-service | identity-service (write), post-service (write) |
| `org_follows` | `OrgFollow` | relationship-service | identity-service (write), notification-service (read) |
| `user_connections` | `UserConnection` | relationship-service | feed-service (read), identity-service (write), post-service (read), profile-service (read) |
| `credit_ledger` | `CreditLedger` | wallet-service | feed-service (read/write), organization-service (read), post-service (write) |
| `audit_log` | `AuditLog` | shared: libs/audit (every service writes its own rows) | identity-service (read), libs/audit (read/write), organization-service (read) |
| `event_outbox` | `EventOutbox` | shared: libs/events (every service writes its own events) | - |
| `processed_events` | `ProcessedEvent` | shared: libs/events (every consumer records its own) | - |

**Why identity-service writes so many tables:** account deletion. It removes a
person's rows everywhere in one transaction today. When services are carved out,
it publishes an "account deleted" event instead and each owner deletes its own
rows (the deletion duty under the DPDP Act still has to reach every table).

**Not read or written through Prisma:** `recognised_institutions` (directory data),
`post_stats` (kept up to date by database functions, stats_post_add and friends).

## MongoDB

| Collection | Owner | Notes |
|---|---|---|
| `notifications` | notification-service | `database/mongodb/README.md` |

## Redis

Key families and owners: `database/redis/README.md`.

## Search

Search runs directly on PostgreSQL (`posts.search_tsv` and trigram/GIN indexes in `database/postgres/`), read by `search-service`.
