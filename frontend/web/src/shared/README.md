# shared

Code used by three or more features: UI pieces, the app frame, the API client, the signed-in user, hooks, helpers and form rules.

## What is inside

| Name | What it is |
|---|---|
| `api-client/` | The HTTP client to the API: base URL, errors, token refresh, messages for people, health check. |
| `layout/` | The app frame and navigation: shell, user menu, page skeletons, pull to refresh. |
| `mobile/` | Phone-only parts of the website: pull to refresh and its indicator. The phone app (frontend/mobile) is separate. |
| `pdf/` | Reading text from a PDF in the browser (used by resume and post autofill). |
| `session/` | The signed-in user (useMe), keeping the session alive, idle warning, signed-out handling. |
| `ui/` | Generic UI pieces with no product logic: buttons, menus, icons, avatar, select, skeleton. |
| `utils/` | Small helpers: age, legal links, display preferences, site settings, text. |


_Keep this file current when you add, move or remove files here._
