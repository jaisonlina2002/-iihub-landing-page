# workflows

The two GitHub Actions workflows. Both run on the I2HUB self-hosted runner, so they use no GitHub minutes.

## What is inside

| Name | What it is |
|---|---|
| `ci.yml` | CI POLICY (2026-10-08): runs ONLY for main, development and milestone/* branches - feature/* pushes get no CI (saves runner time). |
| `deploy.yml` | Runs only when started by hand (workflow_dispatch), only from development. |


_Keep this file current when you add, move or remove files here._
