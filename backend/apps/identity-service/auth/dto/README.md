# dto

Request body shapes for the sign-in and sign-up endpoints, with their validation rules.

## What is inside

| Name | What it is |
|---|---|
| `email-or-username.validator.ts` | Exports `USERNAME_PATTERN`, `isEmailOrUsername`, `IsEmailOrUsername` |
| `forgot-password.dto.ts` | Request body shape and its validation rules. |
| `login.dto.ts` | Request body shape and its validation rules. |
| `org-domain-status.query.dto.ts` | Request body shape and its validation rules. |
| `org-login.dto.ts` | Request body shape and its validation rules. |
| `org-register.dto.ts` | Request body shape and its validation rules. |
| `refresh.dto.ts` | Request body shape and its validation rules. |
| `register.dto.ts` | Request body shape and its validation rules. |
| `resend-otp.dto.ts` | Normalised like RegisterDto.email so the code is found under the same key. |
| `reset-password.dto.ts` | Request body shape and its validation rules. |
| `verify-otp.dto.ts` | Normalised like RegisterDto.email so the code is found under the same key. |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
