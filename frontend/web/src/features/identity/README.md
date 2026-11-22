# identity

Sign-in, sign-up, one-time codes, Google sign-in, the account and the settings screens. Matches backend identity-service.

## What is inside

| Name | What it is |
|---|---|
| `api/` | Calls to identity-service: sign-in, sign-up, account, signed-in devices, sign-in history. |
| `components/` | Sign-in and sign-up screens and their parts. |
| `useOtpTimer.ts` | OTP screen controller: countdown timer, digit-box traversal, and mapping of verify/resend failures onto the UI error flags (AC-01.2). |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
