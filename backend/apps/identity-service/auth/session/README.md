# session

Sign-in sessions: cookies, access tokens, the session guard on every request, signed-in devices, trusted devices and ending sessions.

## What is inside

| Name | What it is |
|---|---|
| `cookie.util.ts` | Minimal cookie helpers so the browser session flow works without pulling in cookie-parser: parse the request Cookie header, serialize Set-Cookie values. |
| `device-ip.ts` | Turns a device's network address into something a person can recognise without it pointing at one address (M2-6-12A, TC_LOGIN_001). |
| `device-label.ts` | Names a device by browser and operating-system FAMILY, never by version (M2-6-12A): "Chrome on Windows", "Safari on iPhone", "Edge on Android". |
| `device-retention.service.ts` | Logic for device retention. `DeviceRetentionService`: `onApplicationBootstrap()`, `onModuleDestroy()`, `sweep()`, `sweepSessionHistory()` |
| `jwt.config.ts` | Exports `DEFAULT_JWT_EXPIRES_IN`, `parseDurationSeconds`, `jwtOptionsFromConfig` |
| `session-activity.controller.ts` | HTTP endpoints under `/api/session`. |
| `session-cookies.ts` | Exports `sessionCookies` |
| `session-eviction.notifier.ts` | `SessionEvictionNotifier`: `notify()` |
| `session-expired.exception.ts` | An error type. |
| `session.constants.ts` | Constants this module shares. Exports `SESSION_IDLE_TIMEOUT_SECONDS`, `SESSION_ACTIVITY_MIN_INTERVAL_MS`, `SESSION_ABSOLUTE_LIFETIME_SECONDS`, `TRUSTED_DEVICE_LIFETIME_SECONDS`, `MAX_SESSIONS_PER_USER`... |
| `session.decorators.ts` | Decorators used on controllers: `@Public()`, `@OptionalAuth()`, `@BackgroundRequest()`, `@CurrentSession()`, `@OptionalSession()`. |
| `session.guard.ts` | Checks each request before it reaches the handler. |
| `session.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `session.scripts.ts` | Lua scripts for the session hash. |
| `session.service.ts` | Logic for session. `SessionService`: `createSession()`, `authenticate()`, `recordActivity()`, `refresh()`, `revoke()`, `revokeAll()`... |
| `session.types.ts` | TypeScript types. Exports `SessionRecord`, `AccessTokenPayload`, `SessionPrincipal`, `IssuedTokens`, `CreatedSession`... |
| `sign-in-device.service.ts` | Logic for sign in device. `SignInDeviceService`: `record()` |
| `trusted-device.service.ts` | Logic for trusted device. `TrustedDeviceService`: `issue()`, `isTrusted()`, `revokeAll()`, `listTrusted()`, `revokeTrusted()`, `resolveDevice()`... |

Tests: 12 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
