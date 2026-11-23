# identity-service

Identity service: sign-up, sign-in, sessions and signed-in devices, roles, Google sign-in, one-time codes, and the account itself (details, export, deletion).

## What is inside

| Name | What it is |
|---|---|
| `account/` | The signed-in person's account: details, data export and account deletion (which reaches every table that holds their data). |
| `auth/` | Sign-up, sign-in, sign-out, password reset, Google sign-in, sessions and roles, for people and for organisations. |
| `otp/` | One-time codes sent by email (and later SMS) for sign-in and verification. |


_Keep this file current when you add, move or remove files here._
