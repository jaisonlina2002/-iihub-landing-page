# validation

Form validation rules, kept the same as the server's (backend profile.constants.ts, org-registration.constants.ts).

## What is inside

| Name | What it is |
|---|---|
| `auth.ts` | Sign-in: email, password and the messages for each failure. |
| `org.ts` | Organisation sign-up: work email (no free mail domains), name, mobile. |
| `profileSetup.ts` | Profile set-up fields and limits. |
| `signup.ts` | Individual sign-up: name, mobile, password, terms. |

Tests: 4 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

_Keep this file current when you add, move or remove files here._
