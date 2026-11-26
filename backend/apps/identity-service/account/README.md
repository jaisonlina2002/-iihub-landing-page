# account

The signed-in person's account: details, data export and account deletion (which reaches every table that holds their data).

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `account-deletion.service.ts` | Logic for account deletion. `AccountDeletionService`: `deleteAccount()` |
| `account.constants.ts` | Constants this module shares. Exports `ACCOUNT_MESSAGES`, `PENDING_CONTACT_SECONDS`, `PASSWORD_ATTEMPTS`, `pendingKey`, `otpKey`... |
| `account.controller.ts` | HTTP endpoints under `/api/account`. |
| `account-emails.controller.ts` | HTTP endpoints under `/api/account/emails`: list, add, resend, verify, make primary and remove the person's email addresses. |
| `account.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `account.service.ts` | Logic for account. `AccountService`: `updateName()`, `updateDateOfBirth()`, `changePassword()`, `sendContactCode()`, `verifyContact()`, `confirmPassword()`, `suggest()`... |
| `login-activity.service.ts` | Logic for login activity. `LoginActivityService`: `listSessions()`, `signOutSession()`, `signOutOtherSessions()`, `listSignIns()` |

Tests: 3 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/account`
- **PostgreSQL tables used** (Prisma model names): `affiliationRemoval`, `alertMatchJob`, `auditLog`, `documentAccessRequest`, `emailOutbox`, `institution`, `institutionMember`, `mediaAsset`, `notificationPreference`, `notificationRule`, `orgAffiliation`, `orgFanoutJob`, `orgFollow`, `orgMember`, `organization`, `post`, `postApplication`, `postAttachment`, `postComment`, `postLike`, `postReshare`, `user`, `userConnection`, `userDevice`, `userEducation`, `userEmployment`, `userResume`
- **Uses these modules:** `auth`, `media-service`, `notification-service`, `otp`, `profile-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
