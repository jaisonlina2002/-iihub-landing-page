# google

Google sign-in (OAuth): the redirect, the callback and linking a Google account.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `google-auth.controller.ts` | HTTP endpoints under `/api/auth`. |
| `google-auth.service.ts` | Logic for google auth. `GoogleAuthService`: `start()`, `handleCallback()`, `pendingProfile()`, `confirm()`, `fail()` |
| `google-oauth.client.ts` | `HttpGoogleOAuthClient`: `authorizationUrl()`, `exchangeCode()`, `fetchProfile()` |
| `google-session.store.ts` | `GoogleSessionStore`: `saveState()`, `consumeState()`, `savePending()`, `getPending()`, `deletePending()` |
| `google.config.ts` | Exports `GoogleConfig`, `readGoogleConfig` |
| `google.constants.ts` | Constants this module shares. Exports `GOOGLE_OAUTH_CLIENT`, `GOOGLE_STATE_COOKIE`, `GOOGLE_PENDING_COOKIE`, `GOOGLE_COOKIE_PATH`, `GOOGLE_STATE_TTL_SECONDS`... |
| `pkce.util.ts` | Exports `newState`, `newCodeVerifier`, `codeChallengeFor` |

Tests: 3 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
