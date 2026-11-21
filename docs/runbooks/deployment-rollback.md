# Deployment & Rollback — Staging

> **Status: DRAFT.** The pipeline is written but cannot run yet. `STAGING_SSH_HOST`,
> `STAGING_SSH_USER` and `STAGING_SSH_KEY` are still with the Infra/PM team.
> Once they are added under **Settings → Secrets and variables → Actions**, the
> workflow activates by itself — nothing in this file needs changing.

---

## 1. What a deploy actually does

`.github/workflows/deploy.yml` runs three jobs:

| Job | What it does | Failure means |
|---|---|---|
| **Preflight** | Checks you typed `deploy`, and that all SSH secrets exist | Nothing ran. Fix and re-run. |
| **Build** | Builds `identity-access` and `web` images, pushes both to GHCR tagged with the **commit SHA** | Nothing reached the server. |
| **Deploy** | SSH in → `docker compose pull` → `prisma migrate deploy` → `docker compose up -d` → poll `/health` | **Server may be mid-change.** Read §4. |

Images are **tagged with the commit SHA**, not `latest`. That is deliberate: a
SHA never moves, so an older image is always still in GHCR and always addressable.

---

## 2. Rolling back code (the easy part)

A rollback is just a deploy of an older commit.

### 2.1 Find the SHA you want

In GitHub: **Actions → Deploy to Staging → the last green run**. The SHA is in
the run name, or read it from the log line:

```
Pushed ghcr.io/.../identity-access:3f2a91c4d5e6
```

### 2.2 Get that commit onto a branch you can dispatch from

`workflow_dispatch` only runs against a branch that exists on the remote.

```bash
git fetch origin
git log --oneline -10 origin/milestone-2     # pick the SHA
```

If the commit is already on `milestone-2`, skip to §2.3. If it is not (for
example you need to back out a merge), move the branch pointer:

```bash
git checkout milestone-2
git reset --hard <GOOD_SHA>
git push --force-with-lease origin milestone-2
```

> ⚠️ `--force-with-lease`, never plain `--force`. The lease refuses the push if
> someone else pushed since your last fetch, which is what stops you overwriting
> a teammate's work.

### 2.3 Re-run the workflow

**Actions → Deploy to Staging → Run workflow**

- Branch: `milestone-2`
- `confirm`: type `deploy`

The workflow rebuilds both images from that commit and rolls the box forward to
it. This is the same path as a normal deploy, so there is no special "rollback
mode" that could behave differently and surprise you.

### 2.4 Confirm

```bash
ssh staging
cd ~/i2hub-staging
docker compose -f infra/server/old-gcp-vm/docker-compose.staging.yml ps
docker compose -f infra/server/old-gcp-vm/docker-compose.staging.yml images
```

`images` prints the SHA tag now running. Then check the endpoints:

```bash
curl -fsS http://localhost:4100/health
curl -fsSI http://localhost/ | head -1      # expect HTTP/1.1 200
```

---

## 3. Rolling back the database (the hard part)

**Code is trivially reversible. Migrations are not.**

`prisma migrate deploy` applies forward-only migrations. A migration that adds a
column can be undone by reverting code, but the column stays. A migration that
**drops or renames** something breaks the old code the moment you roll it back.

### Rule

> Never write a destructive migration in the same release as the code that
> stops using the old column. Split it across two deploys: first move the code
> off the column (release N), then drop it (release N+2, after N has been stable).

### 3.1 Read what actually ran

```bash
ssh staging
cd ~/i2hub-staging
docker compose -f infra/server/old-gcp-vm/docker-compose.staging.yml run --rm \
  identity-access npx prisma migrate status
```

This prints applied vs. pending migrations and the timestamp of each.

### 3.2 Decide which case you are in

| Situation | What to do |
|---|---|
| Migration was **additive** (new table, new nullable column) | Just roll back the code (§2). Old code ignores the new objects. Nothing else to do. |
| Migration **changed data** (backfilled a column) | Roll back the code, then assess the data by hand. There is no automatic undo. |
| Migration **dropped or renamed** something | Rolling back the code will crash. Restore from backup (§3.3) or write a **new forward migration** that reconstructs the object. |

### 3.3 Restore from backup

Backups are the only true undo for data. Confirm the backup schedule with Infra
— this section cannot be verified until they confirm it.

```bash
ssh staging
cd ~/i2hub-staging
docker compose -f infra/server/old-gcp-vm/docker-compose.staging.yml stop identity-access   # stop writes first
# ... restore procedure supplied by Infra ...
docker compose -f infra/server/old-gcp-vm/docker-compose.staging.yml start identity-access
```

> Stop the API **before** restoring. Restoring underneath a running app writes
> new rows into a database that is being replaced.

---

## 4. When the deploy job itself fails

The deploy job's last two steps poll health for up to 5 minutes. If it goes red:

### 4.1 Identify which step failed

| Failed step | Meaning | First move |
|---|---|---|
| `Verify SSH reachability` | Wrong host/user/key, or port blocked | Re-check the secrets. Nothing changed on the box. |
| `Pull images` | Image missing from GHCR, or the box cannot log in | Check the Build job actually pushed. |
| `migrations` | A migration failed to apply | **Do not retry blindly.** See §3. The box is on the OLD code, so the site is still up. |
| `starting the stack` | Compose rejected the config | Usually a missing env var on the box. |
| `Wait for the health endpoints` | Containers started but do not answer | **This is the dangerous one — the box is mid-change.** |

### 4.2 The health check failed — what now

```bash
ssh staging
cd ~/i2hub-staging

docker compose -f infra/server/old-gcp-vm/docker-compose.staging.yml ps          # what is running / restarting?
docker compose -f infra/server/old-gcp-vm/docker-compose.staging.yml logs --tail=100 identity-access
docker compose -f infra/server/old-gcp-vm/docker-compose.staging.yml logs --tail=100 web
```

Most common causes, in order of likelihood:

1. **A required env var is missing on the box.** The staging compose file uses
   `${VAR:?message}` for `POSTGRES_PASSWORD`, `DATABASE_URL`, `JWT_SECRET`,
   `CORS_ORIGINS` and the two image tags. Compose refuses to start and prints
   exactly which one. Set it in `~/i2hub-staging/.env` on the box and `up -d` again.
2. **Migration applied but the app expects something else** — an old image
   paired with a new schema. Roll forward to the matching commit (§2).
3. **Port already bound** by a leftover container from a previous attempt.

### 4.3 Emergency stop

If the site must come down rather than serve errors:

```bash
ssh staging
cd ~/i2hub-staging
docker compose -f infra/server/old-gcp-vm/docker-compose.staging.yml stop identity-access web
```

`stop`, **not** `down`. `down` also removes the network, and `--volumes` would
delete the Postgres data directory. Only `down --volumes` loses data, and that
is never part of a rollback.

---

## 5. The `.env` trap on the server

`docker compose` auto-loads `.env` from the directory it runs in. That is
convenient locally and **dangerous on a server**, because it means a copy of the
development `.env` will silently satisfy every variable.

On the staging box, `~/i2hub-staging/.env` must contain:

- a **`JWT_SECRET` unique to staging** — never the development one. If they
  match, anyone holding the dev secret can mint tokens accepted by staging.
- a real `DATABASE_URL` and `POSTGRES_PASSWORD`
- `CORS_ORIGINS` set to the staging web origin only, not `localhost`
- the two image tags, normally injected by the workflow

Verify what the running API actually sees:

```bash
docker compose -f infra/server/old-gcp-vm/docker-compose.staging.yml exec -T identity-access printenv | grep -E '^(NODE_ENV|CORS_ORIGINS|JWT_EXPIRES_IN)='
```

Do **not** print `JWT_SECRET` to check it — compare fingerprints instead:

```bash
docker compose -f infra/server/old-gcp-vm/docker-compose.staging.yml exec -T identity-access \
  node -e "console.log(require('crypto').createHash('sha256').update(process.env.JWT_SECRET).digest('hex').slice(0,12))"
```

Compare that prefix against the same command run against the dev box. **Different
prefixes are required.**

---

## 6. Before this pipeline can run — checklist

| # | Item | Owner |
|---|---|---|
| 1 | `STAGING_SSH_HOST` secret | Infra |
| 2 | `STAGING_SSH_USER` secret | Infra |
| 3 | `STAGING_SSH_KEY` secret (private half) | Infra |
| 4 | Matching **public** half in `~/.ssh/authorized_keys` on the box | Infra |
| 5 | `STAGING_SSH_PORT` secret, or confirm 22 | Infra |
| 6 | GitHub **Environment** named `staging` (the deploy job targets it) | Repo admin |
| 7 | Actions **variable** `STAGING_API_URL` — the browser-facing API origin | Repo admin |
| 8 | `~/i2hub-staging/.env` on the box, with a staging-unique `JWT_SECRET` | whoever owns the box |
| 9 | Confirm the **backup schedule** for §3.3 | Infra |
| 10 | Replace `accept-new` with a pinned host key fingerprint | Infra |

Until items 1–3 exist, the **Preflight** job fails in about ten seconds and
nothing touches a server. That is by design.
