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
| `setup-runner.sh` | run once as root | The self-hosted GitHub Actions runner (label `i2hub`). Its 38 GB area, 2 CPU / 7 GB and a 2 GB swap file (`/swapfile-ci`) are limits, not reservations. After every job it deletes containers, volumes, networks and the build cache, but keeps the public base images in `KEEP_IMAGES` and the Node/gitleaks tool folder (`/srv/runner/toolcache`) so a run does not re-download them; its Docker engine runs only during a job. |
| `setup-media-disk.sh` | run once as root; `grow <size>` later | The media disk at `/srv/media`: same layout, accounts (`i2hub-media`, `i2hub-web`) and mount options as on Google Cloud. A disk file of its own (Hostinger sells no second disk), so uploads cannot fill the system disk; `grow` enlarges it while in use. |
| `setup-data-disk.sh` | installed as `/usr/local/sbin/i2hub-data-disk` | The database disk: every database's files (Postgres, Mongo incl. its config folder, Redis, NATS, OpenSearch) and Caddy's certificates at `/srv/i2hub/data`, on a disk file of its own (`/var/lib/i2hub-data.img`, 40 GB reserved, nodev,nosuid,noexec). Databases stay containers; their data is outside them and cannot be filled by anything else. `sudo i2hub-data-disk grow 80G` enlarges it while the site runs; `status` shows use. Moved onto it 22 Nov 2026 (13 s downtime). |
| `i2hub-alert` (+ `.service`, `.timer`) | `/usr/local/sbin/`, `/etc/systemd/system/`; settings in `/etc/i2hub-alert.conf` | Every 5 minutes: disk 70%/85% (main, databases, media, CI area), containers running and healthy, virus scanner running with signatures under 3 days old, site and API answering, memory. Emails `alerts.i2hub@gmail.com` from `alert@i2hub.in` through the CPaaS email API: one email per problem, one reminder a day, and "OK again". `sudo i2hub-alert status` shows the checks; `sudo i2hub-alert test` sends a test email. |
| `i2hub-alert-mail.py` | `/usr/local/sbin/` | Writes the alert emails in plain words: what is wrong, what it means for users, what to do (and "Fixed" when it is back). Subject like "I2HUB staging.i2hub.in - URGENT: The website is not answering". |
| `i2hub-db-backup` (+ `.service`, `.timer`) | `/usr/local/sbin/`, `/etc/systemd/system/` | Daily at `02:30 UTC`: `pg_dump -Fc` into `/srv/i2hub/backups/daily/i2hub-YYYYMMDD.dump` (verified with `pg_restore --list`), plus MongoDB dump when `i2hub-mongo` holds app data. Keeps 7 daily and 4 weekly (Sunday) dumps; emails `alerts.i2hub@gmail.com` on failure. |
| `setup-clamav.sh` | run once as root | The virus scanner, installed on the server (apt `clamav-daemon` + `clamav-freshclam`), not a container. clamd has no network port: it listens only on the socket file `/srv/clamd/clamd.sock` (group `i2hub-scan`, gid 10003), which only `core` and `async` mount. At most 4 scans at once. Logs: `i2hub logs clamav`. |
| `setup-memory.sh` | run once as root | Memory: `vm.max_map_count` for OpenSearch, a 4 GB swap file as a safety net (`vm.swappiness 10`), and the OpenSearch data folder. Applied 22 Nov 2026. See "Memory budget" below. |
| `ssh_host_ed25519.pub` | — | The server's SSH host key, pinned by the deploy workflow. |

Secrets (`/srv/i2hub/config/staging/.env`) and image versions (`images.env`,
written by `i2hub-deploy`) are on the server only, never in Git.

## Layout on the server

```
/srv/i2hub/
  data/            the database disk (own 40 GB disk file, grows in place):
                   postgres/16  mongo  mongo-config  redis  nats  caddy  opensearch
  backups/
  config/staging/   compose file, Caddyfile, .env, images.env  (root only)
/srv/media/         the media disk (own 50 GB disk file, nodev,nosuid,noexec)
  i2hub/            images/ documents/ system/  (owner i2hub-media, uid 10001)
/srv/runner/        CI runner only: fixed 38 GB area, its own Docker
```

## Accounts

| Account | Access |
|---|---|
| `root` | Super Admin, SSH key only |
| `i2hub-subadmin` | `i2hub` tool: status, logs (incl. databases), disk, restart, migrations |
| `i2hub-dev` | `i2hub` tool: status, logs, disk |
| `deploy` | Its key can only run `i2hub-deploy <12-char commit>` |
| `runner` | GitHub Actions jobs; own rootless Docker; no access to `/srv/i2hub`; firewall blocks it from the site's containers; 2 CPU / 7 GB / 2 GB swap cap |

## Deploying

GitHub → Actions → **Deploy to Staging** → branch `development` → type
`deploy`. By hand on the server (same thing): `sudo i2hub-deploy <commit>`.

`i2hub-deploy` runs migrations, starts the stack, then waits up to 120 seconds for
`core`, `async`, and `content` to answer `GET /health`. If they do not become healthy,
it restores `images.env.prev`, runs `docker compose ... up -d --remove-orphans` again,
sends an `i2hub-alert` email (when available), and exits non-zero so the deploy job fails.

**Do not start, update or redeploy the stack from the Hostinger panel (Docker
Manager).** It runs `docker compose` without `images.env`, so it cannot know the
deployed version (on 21 Nov 2026 it brought back 3-day-old images and the API
went down for 40 minutes). Only `i2hub-deploy` deploys; `i2hub restart <service>`
restarts one container. Image versions are only in `images.env`, never in `.env`.

## Containers

| Container | What it runs |
|---|---|
| `i2hub-proxy` | Caddy: HTTPS for the site, API and media hosts |
| `i2hub-gateway` | APISIX: routes, limits, health checks (`infra/gateway`) |
| `i2hub-web` | The website (Next.js) |
| `i2hub-core` | Backend, role `http`: the API except the post side (sign-in, accounts, profiles, organisations, institutions, network, messaging, notifications, search, admin, live updates) |
| `i2hub-content` | Backend, role `http`: the post side of the API (posts, drafts, attachments, feed, likes, comments, applications, documents and NDAs, wallet, picture uploads); the gateway sends those paths here |
| `i2hub-async` | Backend, role `worker`: email, alerts and digest, image scans, fan-out, retention sweeps |
| `i2hub-processor` | Opens uploaded files in a sandbox (no database, no internet): decodes images, reads resume text |
| `i2hub-postgres`, `i2hub-mongo`, `i2hub-redis` | Databases; their files in `/srv/i2hub/data` on the growable database disk |
| `i2hub-opensearch` | Search read model (one node, 1 GB heap, 1 vCPU); internal `search-net` only, no published port, data in `/srv/i2hub/data/opensearch` |

`core`, `content` and `async` run the same image; `APP_ROLE` decides what each does
(`backend/libs/common/app-role.ts`); the gateway decides which API paths core and content get. Uploads waiting for the virus scan sit in
`/srv/media/i2hub/system/ingest` on the media disk (owner-only, never served),
shared by all three and kept across deploys. Logs: `i2hub logs core`, `i2hub logs content`,
`i2hub logs async`, `i2hub logs gateway`, and so on.

### OpenSearch prerequisites

One-time, as root:

`ash
# The container writes as uid 1000 (the `opensearch` user).
install -d -o 1000 -g 1000 /srv/i2hub/data/opensearch
# Lucene needs a high virtual-memory map count; the default is too low.
echo 'vm.max_map_count=262144' | sudo tee /etc/sysctl.d/99-opensearch.conf
sudo sysctl --system
`

Set `OPENSEARCH_PASSWORD` in `/srv/i2hub/config/staging/.env` before the first
start; it becomes the cluster's admin password once and is not changed by
editing `.env` later. One node is not highly available: if it stops, search
keeps answering from PostgreSQL. Two nodes would not be HA either; production
needs three or a managed cluster.

## Memory budget

16 GB RAM (15 GiB usable) plus a 4 GB swap file for the site and a 2 GB one for CI (`/swapfile-ci`). Limits are ceilings, not
reservations; the figures are what each part uses at its peak.

| Part | Peak | Notes |
|---|---|---|
| Linux, Docker, page cache floor | ~1.5 GB | |
| ClamAV (on the server) | ~1.2 GB | `ConcurrentDatabaseReload no`: no double copy at each virus-list update; capped at 2 GB |
| Site containers (11) | ~10.8 GB limits | core 1 GB, content 1 GB, async 1 GB, processor 1 GB, postgres 2 GB, web 768 MB, gateway 512 MB, redis 512 MB, mongo 512 MB (0.25 GB cache), proxy 256 MB, nats 256 MB, opensearch 2 GB |
| OpenSearch (search) | up to 2 GB | 1 GB heap; included in the 10.8 GB container limits above |
| **Whole server (before CI runner)** | **~14.5 GB** | Linux + ClamAV + container limits; ~0.5 GB RAM + 4 GB swap left |
| CI runner, only during a run | up to 7 GB | plus up to 2 GB of its own swap; idle otherwise |

Check with `free -h` and `docker stats --no-stream`.

## API gateway

```
Browser → proxy (Caddy, HTTPS) → gateway (APISIX) → web (website host) or core (API host)
```

The proxy sends both hosts to `gateway:9080` (`WEB_UPSTREAM` and `API_UPSTREAM`
in the compose file). Routes and limits: `infra/gateway/README.md`.

**Bypass the gateway** (if it ever misbehaves): in
`/srv/i2hub/config/staging/docker-compose.hostinger.yml` set
`API_UPSTREAM: core:4000` and `WEB_UPSTREAM: web:3000` under the proxy, and `TRUST_PROXY: "1"` under
`x-backend-env`, then
`docker compose --env-file .env --env-file images.env -f docker-compose.hostinger.yml up -d`.
The proxy then reaches core and web directly.

## Scheduled database backups

- **Files on server:** `/usr/local/sbin/i2hub-db-backup`, `/etc/systemd/system/i2hub-db-backup.service`, `/etc/systemd/system/i2hub-db-backup.timer` (fires daily at `02:30 UTC`).
- **Dumps:** `/srv/i2hub/backups/daily/` (7 newest) and `/srv/i2hub/backups/weekly/` (4 newest Sunday copies).
- **Run by hand:** `sudo i2hub-db-backup`
- **Verify a dump:** `docker exec -i i2hub-postgres pg_restore --list < /srv/i2hub/backups/daily/i2hub-YYYYMMDD.dump`
- **Restore PostgreSQL** (stop `core`, `async`, `content`, `processor` first):
  ```bash
  docker exec -i i2hub-postgres sh -c 'pg_restore --clean --if-exists -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < /srv/i2hub/backups/daily/i2hub-YYYYMMDD.dump
  ```
- **Restore MongoDB** (if a `i2hub-mongo-YYYYMMDD.archive.gz` exists):
  ```bash
  docker exec -i i2hub-mongo mongorestore --archive --gzip --drop < /srv/i2hub/backups/daily/i2hub-mongo-YYYYMMDD.archive.gz
  ```
