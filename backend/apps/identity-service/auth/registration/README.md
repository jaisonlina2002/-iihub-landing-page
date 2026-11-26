# registration

Creating new accounts: people, organisations and institutions, with email verification codes.

## What is inside

| Name | What it is |
|---|---|
| `org-registration.constants.ts` | Organisation sign-up. |
| `org-registration.service.ts` | Logic for org registration. `OrgRegistrationService`: `loginKind()`, `register()` (any email; a work address records its domain) |
| `registration.constants.ts` | Account_role values a person can choose in profile setup (Master doc 6.2) - the five individual personas. |
| `registration.service.ts` | Logic for registration. `RegistrationService`: `register()`, `completeEmailVerification()`, `findAccountForReset()`, `emailForResetIdentifier()`, `completePasswordReset()` |

Tests: 6 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
