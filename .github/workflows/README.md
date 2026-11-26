# workflows

The four GitHub Actions workflows. All run on the I2HUB self-hosted runner, so they use no GitHub minutes.

Every workflow ends with a readable summary on its run page (✅/❌ and, for a failure, why and how to fix it). The deploy summary also lists every commit deployed since the last deploy.

Use the manual `full` input **only after changing the CI runner itself** (setup-runner.sh, hooks, Docker images). A normal push already tests its own changes; ticking `full` just repeats that work and adds 7–15 minutes. The gateway check takes about a minute because it starts APISIX and cores in Docker, waits for them to answer, then makes every route/size/failover check as a separate short-lived container.

`setup-node` deliberately does **not** use `cache: 'npm'`: the self-hosted runner's own `~/.npm` download cache survives every job, while GitHub's cache service would send ~354 MB back on every run. Node comes from the runner's local tool cache. `npm ci` still reinstalls from the lock file each run.

## What is inside

| Name | What it is |
|---|---|
| `ci.yml` | CI for main, development and milestone-* (and by hand for any branch). One job, first come first served. Checks what changed since the branch's last green run (scripts/ci-plan.py): only the parts and tests that need it, the full suite when a change affects everything. Every run: secret scan (gitleaks, .gitleaks.toml) and dependency vulnerabilities (npm audit, high and critical). A failing part does not stop the others. |
| `deploy.yml` | Deploy to staging, by hand, from development only, and only for a commit that passed CI. Builds (or reuses) the images, scans them (Trivy: high and critical with a fix stop the deploy; accepted risks in .trivyignore), deploys over SSH (the server checks the health of the API, web and gateway). The outside check of the live site is the separate Playwright smoke. |
| `ghcr-cleanup.yml` | Every night at 02:30 IST and by hand: keeps the 5 newest backend and frontend images in GHCR and deletes older ones. Separate from the deploy so it never holds a deploy up. The staging server keeps its own 5 newest images for rollback. |
| `playwright-smoke.yml` | Manual Playwright smoke against live staging, on the Hostinger runner (never on a PC). Public pages, plus signed-in bell/notifications/network/search/settings when the `STAGING_SMOKE_EMAIL` / `STAGING_SMOKE_PASSWORD` secrets are set. |


_Keep this file current when you add, move or remove files here._
