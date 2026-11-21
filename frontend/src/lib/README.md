# lib

Non-visual code: the API client, validation, formatting and helpers. No React components here.

## What is inside

| Name | What it is |
|---|---|
| `alerts/` | Client-side logic for custom alerts. |
| `api/` | One file per backend area: the functions that call the API and the types of what comes back. |
| `autofill/` | Filling a post form from an uploaded document. |
| `image/` | Image helpers: resizing and cropping in the browser before upload. |
| `notifications/` | Client-side logic for notifications: grouping and the live Socket.IO connection. |
| `org/` | Client-side logic for the organisation workspace. |
| `pdf/` | Reading text from a PDF in the browser. |
| `posts/` | Client-side logic for posts: the post types, form schema, drafts and the feed. |
| `profile/` | Client-side logic for profiles: entries, privacy, resume reading and PDF output. |
| `validation/` | Form validation rules, kept the same as the server's. |
| `age.ts` | The youngest age that may use I2HUB (the server enforces it too). |
| `alerts.ts` | Exports `POST_TYPE_OPTIONS`, `ROLE_OPTIONS`, `STATE_OPTIONS`, `MAX_ITEMS`, `titleCase`... |
| `legal.ts` | The version of the Privacy Policy and the Terms (one date for both). |
| `navigation.ts` | Leaves the current page for another one (a full page load). |
| `preferences.ts` | Exports `DateStyle`, `TimeStyle`, `TextSize`, `Preferences`, `DEFAULT_PREFERENCES`... |
| `session-ended.ts` | When a session is ended from somewhere else - Terminate in Settings on another device, "Sign out of all devices", a password reset, or a 4th sign-in pushing this one out |
| `site.ts` | Exports `SITE_NAME`, `SITE_FULL_NAME`, `SITE_TITLE`, `SITE_DESCRIPTION`, `SITE_URL`... |
| `text.ts` | Small text helpers shared by the screens that draw a person's name. |
| `usePullToRefresh.ts` | React hook: pull to refresh. |

Tests: 4 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
