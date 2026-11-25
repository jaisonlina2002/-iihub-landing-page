# Platform admin API client

Typed calls to the platform admin's own door (`/api/platform/*`): sign-in and
sign-out, the organisation/institution review list, and the decision endpoint.

The routes use the `i2hub_pa` admin cookie, not a user session. A 401 is turned
into `PlatformSessionExpiredError` so the screen can send the admin back to the
login page; the shared API client is told not to try a user-session refresh for
`/api/platform/` paths.

`platform.ts` — calls, review types, and the allow-list of actions for each
status.
