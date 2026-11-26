# Deployment and rollback: staging (Hostinger)

| | |
|---|---|
| Server | Hostinger KVM 4, `189.72.159.167`, Ubuntu 24.04 (since 20 Nov 2026; the Google Cloud VM is retired) |
| Hosts | `staging.i2hub.in` (web), `api-staging.i2hub.in` (API), `media.staging.i2hub.in` (images) |
| Stack | `/srv/i2hub/config/staging/` on the server; source in `infra/` |
| Updated | 21 Nov 2026 |

Shorthand used below, on the server as root:

```bash
cd /srv/i2hub/config/staging
C="docker compose --env-file .env --env-file images.env -f docker-compose.hostinger.yml"
```

## 1. What a deploy does

GitHub → Actions → **Deploy to Staging** → branch `development` → type `deploy`.
Every job runs on the self-hosted runner (no GitHub minutes).

1. **preflight**: refuses anything but `development` and the word `deploy`.
2. **build**: builds `backend` and `frontend` images, tagged with the 12-character
   commit, and pushes them to GHCR. An image whose source did not change is not
   rebuilt; the existing one gets the new tag.
3. **deploy**: sends `infra/compose/docker-compose.hostinger.yml`,
   `infra/proxy/Caddyfile` and `infra/gateway/*.yaml` to the server and runs
   `i2hub-deploy <commit>` (the only thing the deploy key may run). It:
   - checks the files (compose valid, routes file ends with `#END`) before using them;
   - writes `images.env` (and keeps the previous one as `images.env.prev`);
   - pulls the images and runs the database migrations in a one-off `core`
     container. **A failed migration stops the deploy; nothing is restarted.**
   - starts the stack (`up -d`), restarts the proxy only if the Caddyfile
     changed and the gateway only if its files changed;
   - waits for `core`, `async`, `web` and the gateway path to answer `/health`;
   - keeps the 5 newest backend and frontend images on the server.
   Then the job keeps the 5 newest backend and frontend images in GHCR.
4. **summary**: the run page. To check the live site from outside, run the
   Playwright smoke workflow (`playwright-smoke.yml`) by hand.

Log on the server: `journalctl -t i2hub-deploy` (one `start` and one `done` line per deploy).

## 2. Rolling back the code

### 2.1 Fastest: redeploy an earlier version on the server

The server keeps the last 5 backend and frontend images, so an earlier version
starts in about a minute, with no build.

```bash
cat images.env.prev                       # the version before the current one
docker images | grep -E 'backend|frontend' # the versions still on the server
sudo i2hub-deploy <12-character commit>   # run it again with that version
```

Run without new files, `i2hub-deploy` keeps the compose file, Caddyfile and
gateway files that are on the server. If the bad deploy also changed those, put
back the earlier ones from Git first (§2.3).

### 2.2 Through GitHub (keeps Git and staging the same)

1. Revert the bad commit on `development` (`git revert <commit>`), run CI, push.
2. Run **Deploy to Staging**. Unchanged images are reused, so it is quick.

Prefer this one when the problem is in the code: the next deploy would
otherwise bring the bad version back.

### 2.3 Only a config file was wrong

Each deploy overwrites the files from Git. Revert the change in `infra/` and
deploy again, or, in an emergency, copy the earlier file from Git to the server
and run `$C up -d` (`proxy`, `gateway` restart: `$C restart proxy gateway`).

### 2.4 Confirm

```bash
i2hub status                                   # every container Up / healthy
curl -s https://api-staging.i2hub.in/health    # {"service":"backend","status":"ok",...}
sudo i2hub-alert status                        # all checks OK
```

## 3. Rolling back the database

**Migrations only go forward.** Rolling the code back does not undo a migration.

1. See what ran: `$C exec core npx prisma migrate status`, and the
   `_prisma_migrations` table.
2. If the old code still works with the new schema (an added column or table),
   leave the schema; just roll the code back.
3. If not, each migration folder in `database/postgres/baseline/migrations/` that changed
   existing data has a `down.sql`. Run it by hand as root, in reverse order,
   after reading it, then delete that migration's row from `_prisma_migrations`.
4. Data lost or damaged: restore from a backup. **Nightly off-server backups are
   not set up yet** (planned); until then the only copy is the Hostinger
   snapshot (hPanel → Backups & Monitoring → Snapshots), which rolls back the
   whole server. Take one before any risky change.

## 4. When the deploy itself fails

| Failed at | Look at | Usual cause |
|---|---|---|
| preflight | the job log | wrong branch or confirmation word |
| build | the job log | build error; the server is untouched |
| deploy, "refused file" / "not valid" | the job log | a bad compose or gateway file; nothing changed on the server |
| deploy, migrations | `journalctl -t i2hub-deploy`, the job log | the migration failed; the old version is still running |
| deploy, "never became healthy" | `i2hub logs core 200`, `i2hub logs async`, `i2hub logs gateway` | the new version does not start; roll back (§2.1) |

**The site is down and the cause is unclear:** roll back (§2.1) first, then
look for the cause.

**The gateway misbehaves:** send the API host straight to `core`: in
`docker-compose.hostinger.yml` set `API_UPSTREAM: core:4000` (proxy) and
`TRUST_PROXY: "1"` (`x-backend-env`), then `$C up -d`.

**Emergency stop** (keeps the data, stops the app): `$C stop core async web`.
Start again with `$C up -d`.

## 5. Secrets on the server

`/srv/i2hub/config/staging/.env` (root only, never in Git) holds every secret.
A deploy never changes it. A new setting is added there by root, then
`$C up -d` applies it. The names and examples are in
`infra/compose/staging.env.example`.

## 6. Email alerts

`i2hub-alert` checks the disks, containers, site and memory every 5 minutes and
emails `iihub.admin@gmail.com`. A normal deploy does not alert (checks must fail
twice in a row). `sudo i2hub-alert status` shows the checks.
