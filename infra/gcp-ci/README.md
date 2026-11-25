# Temporary GCP CI runner

Short-lived self-hosted runner used while the Hostinger runner is unavailable.
It only runs the **IIHub AEMS CI Pipeline** and the staging smoke test. Deploy to
Staging keeps the `i2hub` label and therefore stays on Hostinger — the GCP runner
has its own `i2hub-gcp` label.

## Host

- VM: `i2hub-staging`, zone `asia-south1-a`, Ubuntu 26.04, 4 vCPU / ~8 GB, 67 GB disk.
- SSH: `ssh -i ~/.ssh/i2hub_staging iihub_admin@8.234.127.87`
- Runner name: `gcp-ci-tmp`, labels `self-hosted,Linux,X64,i2hub-gcp`.
- Service: `actions.runner.Indian-Innovators-Hub-IIHub_Project.gcp-ci-tmp.service`
  (systemd, runs as `iihub_admin`).

## What was installed

1. Reclaimed the old staging stack from the VM (containers and unused images;
   Docker volumes were kept). This freed ~59 GB.
2. Node 24 (matches `.nvmrc`), npm.
3. **PostgreSQL client (`psql`)** — required: the Jest global setup shells out
   to `psql` to create per-run test databases; without it CI fails with
   `spawnSync psql ENOENT`.
4. Playwright OS dependencies (`npx playwright install-deps chromium`) and
   Chromium for user `iihub_admin`.
5. GitHub Actions runner 2.338.2, registered with `--labels i2hub-gcp --name
   gcp-ci-tmp`, installed as a systemd service.

Use `gcp-runner-setup.sh` (kept in the ops notes) to reproduce steps 2–5.

## Cutover

- Stop the Hostinger runner only (staging containers stay up):
  ```
  sudo -u runner XDG_RUNTIME_DIR=/run/user/1003 systemctl --user stop actions-runner.service
  ```
- Confirm CI jobs land on `gcp-ci-tmp` by checking the **Set up runner** step or
  the runner workspace path (`/home/iihub_admin/actions-runner/_work/...`) in logs.
- Run full CI with the default 2 workers; the workflow's OOM fallback retries
  with 1 worker only on real `SIGKILL`/heap errors.

## Revert

`.github/workflows/restore-hostinger-runner.yml` is scheduled for **1 Jan 2027,
00:00 UTC**. It starts the Hostinger runner (user systemd service, uid 1003),
switches `ci.yml` and `playwright-smoke.yml` back to the `i2hub` label, and then
removes the `gcp-ci-tmp` runner from the repository, so all jobs return to
Hostinger. It needs secrets `HOSTINGER_SSH_KEY` and `RUNNER_ADMIN_TOKEN` (both
are already set on the repository).

Manual revert:

```bash
# in the repo: change the runs-on line in .github/workflows/ci.yml and
# .github/workflows/playwright-smoke.yml back to [ self-hosted, i2hub ], commit and push
# on GCP VM
sudo systemctl stop actions.runner.Indian-Innovators-Hub-IIHub_Project.gcp-ci-tmp.service
# on Hostinger
sudo -u runner XDG_RUNTIME_DIR=/run/user/1003 systemctl --user start actions-runner.service
# in GitHub: Settings > Actions > Runners > gcp-ci-tmp > Remove
```
