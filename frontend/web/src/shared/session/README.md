# session

The signed-in user (useMe), keeping the session alive, idle warning, signed-out handling.

## What is inside

| Name | What it is |
|---|---|
| `IdleSessionWarning.tsx` | Component: idle session warning. |
| `session-ended.ts` | When a session is ended from somewhere else - Terminate in Settings on another device, "Sign out of all devices", a password reset, or a 4th sign-in pushing this one out |
| `useMe.ts` | React hook: me. |
| `useSessionKeepAlive.ts` | React hook: session keep alive. |
| `useSignedInRedirect.ts` | Client hook: redirects signed-in accounts to feed or org dashboard. |
| `viewerKind.ts` | Exports `ViewerIsOrgContext`, `useViewerIsOrg` |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
