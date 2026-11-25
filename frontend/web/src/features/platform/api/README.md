# Platform admin API calls

`platform.ts` wraps `/api/platform/login`, `/logout`, `/organisations` and the
decision route for the review screen. It maps a 401 to
`PlatformSessionExpiredError` and keeps error messages in plain words.
