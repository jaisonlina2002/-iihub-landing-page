# workflows

The two GitHub Actions workflows. Both run on the I2HUB self-hosted runner, so they use no GitHub minutes.

## What is inside

| Name | What it is |
|---|---|
| `ci.yml` | CI for main, development and milestone-* (and by hand for any branch). One job, so runs go first come, first served on the one runner: each run waits until the previous one has finished; nothing is cancelled. Runs only the parts whose files changed. |
| `deploy.yml` | Runs only when started by hand (workflow_dispatch), only from development. |


_Keep this file current when you add, move or remove files here._
