# Hostinger staging server

Staging runs on a Hostinger KVM 4 VPS (Ubuntu 24.04, 4 vCPU, 16 GB, 200 GB),
IP 189.72.159.167. It replaced the Google Cloud VM on 20 November 2026.

## Files

| File | Where it lives on the server | Purpose |
|---|---|---|
| `docker-compose.hostinger.yml` | `/srv/i2hub/config/staging/` | The staging stack. Same services and images as `infra/server/old-gcp-vm/docker-compose.staging.yml`; all data in folders under `/srv/i2hub`, outside the containers. |
| `../staging/Caddyfile` | `/srv/i2hub/config/staging/` | HTTPS and the media host (shared with the old VM). |
| `../../infra/gateway/*.yaml` | `/srv/i2hub/config/staging/gateway/` | The API gateway (APISIX): routes and settings. Copied by `i2hub-deploy`. |
| `i2hub-deploy` | `/usr/local/sbin/i2hub-deploy` | The only command the `deploy` SSH key can run: pull, migrate, start, health checks. |
| `setup-access.sh` | run once as root | Role-based access: `i2hub-subadmin`, `i2hub-dev`, the `i2hub` tool. |
| `setup-runner.sh` | run once as root | The self-hosted GitHub Actions runner (label `i2hub`). |
| `ssh_host_ed25519.pub` | — | The server's SSH host key, pinned by the deploy workflow. |

Secrets (`/srv/i2hub/config/staging/.env`) and image versions (`images.env`,
written by `i2hub-deploy`) are on the server only, never in Git.

## Layout on the server

```
/srv/i2hub/
  data/postgres/16  data/mongo  data/redis  data/nats  data/clamav  data/caddy
  media/            images/ documents/ system/  (owner uid 10001)
  backups/
  config/staging/   compose file, Caddyfile, .env, images.env  (root only)
/srv/runner/        CI runner only: fixed 40 GB area, its own Docker
```

## Accounts

| Account | Access |
|---|---|
| `root` | Super Admin, SSH key only |
| `i2hub-subadmin` | `i2hub` tool: status, logs (incl. databases), disk, restart, migrations |
| `i2hub-dev` | `i2hub` tool: status, logs, disk |
| `deploy` | Its key can only run `i2hub-deploy <12-char commit>` |
| `runner` | GitHub Actions jobs; own rootless Docker; no access to `/srv/i2hub`; firewall blocks it from the site's containers; 2 CPU / 7 GB cap |

## Deploying

GitHub → Actions → **Deploy to Staging** → branch `development` → type
`deploy`. By hand on the server (same thing): `sudo i2hub-deploy <commit>`.

## API gateway

```
Browser → proxy (Caddy, HTTPS) → gateway (APISIX) → core (the API)
```

The proxy sends the API host to `gateway:9080` (`API_UPSTREAM` in the compose
file). Routes and limits: `infra/gateway/README.md`. Logs: `i2hub logs gateway`.

**Bypass the gateway** (if it ever misbehaves): in
`/srv/i2hub/config/staging/docker-compose.hostinger.yml` set
`API_UPSTREAM: core:4000` and `TRUST_PROXY: "1"`, then
`docker compose --env-file .env --env-file images.env -f docker-compose.hostinger.yml up -d proxy core`.
The site keeps working without the gateway.
