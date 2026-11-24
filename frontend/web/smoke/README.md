# Live staging smoke

Playwright checks that run from the I2HUB self-hosted runner through
`.github/workflows/playwright-smoke.yml`:

- `staging.spec.ts` — public pages, then (with `SMOKE_EMAIL`/`SMOKE_PASSWORD`
  from repository secrets) sign-in, bell, notifications page, network, search
  and settings.

`playwright.config.ts` sets the origin from `SMOKE_BASE_URL` and runs one
Chromium worker. No credentials are stored here.
