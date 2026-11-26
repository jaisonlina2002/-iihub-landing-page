# api

Calls to identity-service: sign-in, sign-up, account, signed-in devices, sign-in history.

## What is inside

| Name | What it is |
|---|---|
| `account.ts` | The signed-in person's account details (`GET /api/auth/me`): who they are to the system, as opposed to what their profile says. |
| `emails.ts` | Settings -> Emails: list, add, resend, verify, make primary and remove the person's email addresses (`/api/account/emails`). |
| `auth.ts` | Internal API client for the auth flows. |
| `loginActivity.ts` | Where the signed-in person is signed in, and how they got there (M2-6-12A, M2-6-12B). |
| `sessionActivity.ts` | Exports `reportSessionActivity` |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
