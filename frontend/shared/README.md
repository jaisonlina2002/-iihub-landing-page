# shared

Code used by the website and, later, the phone app. Nothing here may import from `web/` or `mobile/`, a browser API, Next.js or React Native: only plain TypeScript, so both apps can use it. Imported as `@shared/...`; its tests run with the website's (frontend/web/jest.config.js).

## What is inside

| Name | What it is |
|---|---|
| `api/` | What a person reads when a request fails. |
| `types/` | API contract types shared with the backend. |
| `validation/` | Form validation rules, kept the same as the server's. |

The HTTP client itself stays in web/src/shared/api-client for now: it reads Next.js settings and the browser's storage. It moves here, with a small adapter per app, when the phone app starts.

_Keep this file current when you add, move or remove files here._
