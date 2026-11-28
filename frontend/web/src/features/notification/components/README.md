# components

The bell, notification rows, notification and alert settings cards.

## What is inside

| Name | What it is |
|---|---|
| `custom-alerts/` | The custom alerts builder and its matches. |
| `CustomAlertsCard.tsx` | Component: custom alerts card. |
| `NotificationBell.tsx` | Component: notification bell. |
| `NotificationContent.tsx` | Component: notification content. |
| `NotificationGroupRow.tsx` | Component: notification group row. |
| `NotificationPreferencesCard.tsx` | Component: notification preferences card. |
| `notification-config.ts` | Exports `NotificationPresentation`, `NOTIFICATION_CONFIG`, `notificationPresentation`, `NotificationHeadline`, `notificationHeadline` |

Tests: 6 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._

Audit fix (2026-11-27): secondary text uses the `muted` token, small copy uses `text-xs`, brand indigo uses `primary`, and offscreen avatars lazy-load.
