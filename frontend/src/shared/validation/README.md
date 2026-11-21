# validation

Form validation rules, kept the same as the server's.

## What is inside

| Name | What it is |
|---|---|
| `auth.ts` | Client-side validation for the auth forms, plus the sanitizer that keeps internal error details away from the user. |
| `org.ts` | Client-side validation for the organisation track (M2-4-12). |
| `profileSetup.ts` | Returns an error message, or null if valid. |
| `signup.ts` | Client-side validation for the registration form. |

Tests: 4 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
