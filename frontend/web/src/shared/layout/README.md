# layout

The app frame and navigation: shell, user menu, page skeletons, pull to refresh.

## What is inside

| Name | What it is |
|---|---|
| `AppShell.tsx` | Component: app shell. |
| `BarPopover.tsx` | Component: bar popover. |
| `NavigationTracker.tsx` | Component: tracks client-side navigation for in-app history. |
| `PageSkeletons.tsx` | Component: page skeletons. |
| `PreferencesApplier.tsx` | Component: preferences applier. |
| `UserMenu.tsx` | Component: user menu. |
| `navigation.ts` | Leaves the current page for another one (a full page load). |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._

Audit fix (2026-11-27): secondary text uses the `muted` token, small copy uses `text-xs`, brand indigo uses `primary`, and offscreen avatars lazy-load.
