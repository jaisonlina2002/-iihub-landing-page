# otp

One-time codes sent by email (and later SMS) for sign-in and verification.

## What is inside

| Name | What it is |
|---|---|
| `providers/` | The services that deliver one-time codes (email through the CPaaS provider). |
| `templates/` | The email template for one-time codes. |
| `otp-provider.interface.ts` | Exports `OtpProvider` |
| `otp.constants.ts` | Constants this module shares. Exports `OTP_PROVIDER`, `OTP_POLICY`, `OTP_REDIS_PREFIX` |
| `otp.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `otp.service.ts` | Logic for otp. `OtpService`: `generateCode()`, `issue()`, `issueKeyed()`, `issueEmailCode()`, `issueSmsCode()`, `verify()`... |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Uses these modules:** `mail`, `redis`


_Keep this file current when you add, move or remove files here._
