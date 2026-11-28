# settings

The settings screens: account details, sign-in and security, sessions, preferences, deleting the account.

## What is inside

| Name | What it is |
|---|---|
| `AccountDetailsTiles.tsx` | Component: account details tiles. |
| `DeleteAccountCard.tsx` | Component: delete account card. |
| `EmailsCard.tsx` | Settings -> Emails: the sign-in email and added addresses, code entry, make sign-in email (password re-asked), remove, and the verified badge status. |
| `PreferencesCard.tsx` | Component: preferences card. |
| `SecureAccountFlow.tsx` | Component: secure account flow. |
| `SessionsCard.tsx` | Component: sessions card. |
| `SettingsCard.tsx` | Component: settings card. |
| `SettingsOverview.tsx` | Component: settings overview. |
| `SignInSecurityPanel.tsx` | Component: sign in security panel. |
| `format.ts` | Small display helpers shared by the Settings page and the account cards. |
| `securityChecks.ts` | Exports `SecurityCheck`, `securityChecks` |

Tests: 6 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._

Audit fix (2026-11-27): secondary text uses the `muted` token, small copy uses `text-xs`, brand indigo uses `primary`, and offscreen avatars lazy-load.
