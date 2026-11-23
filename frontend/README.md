# frontend

Everything people use: the website today, the phone app later, and the code both share.

## What is inside

| Name | What it is |
|---|---|
| `web/` | The website (Next.js). Its own build, tests and Docker image (`web/Dockerfile`, built with `frontend/` as the context). |
| `mobile/` | The phone app (React Native + Expo, MIT) - later. |
| `shared/` | Code for both apps, with no web or phone dependencies: form validation, error messages, API contract types. Imported as `@shared/...`. |

_Keep this file current when you add, move or remove files here._
