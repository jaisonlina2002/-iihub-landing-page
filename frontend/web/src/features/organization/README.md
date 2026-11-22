# organization

Organisation and institution pages and the organisation workspace. Matches backend organization-service.

## What is inside

| Name | What it is |
|---|---|
| `api/` | Calls to organization-service: organisation profile, pages, people, logos, departments and courses. |
| `components/` | Organisation pages, workspace shell, people tab, post lists. |
| `invitations.ts` | Placeholder until the product decides team roles (organisations have one admin today). |
| `kind.ts` | The two organisation account types the platform distinguishes today (`users.account_type`). |
| `nav.ts` | Exports `OrgNavItem`, `OrgNavGroup`, `ORG_PENDING`, `orgNavFor`, `ORG_NAV`... |
| `preview.ts` | Exports `orgPreview`, `orgDashboardPreview`, `orgVerificationPreview` |
| `settings.ts` | Wording shared by the organisation settings pages and their tests. |
| `status.ts` | Exports `ORG_STATUS`, `orgStatus`, `activityText`, `formatDate` |
| `useDashboardLive.ts` | React hook: dashboard live. |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
