# Media module: implementation status

Started 18 Nov 2026, after you approved Documents 1 and 2 and chose to drop the remaining approval gates. Nothing is committed or deployed yet.

## Slice 1: storage foundation (built, in the working tree)

| Piece | Where | What it does |
|---|---|---|
| Object layout | `backend/apps/media-service/media-store/media-layout.ts` | The documented paths (`ingest/`, `private/`, `public/v/…`, `evidence/`). Every path is checked against one strict pattern before the disk is touched |
| Envelope encryption | `media-store/envelope-crypto.ts` | Each private file gets its own AES-256-GCM key. The file is encrypted in 64 KiB chunks, each checked before release; changed, cut-short or extended files are refused |
| Keys | `media-store/key-provider.ts` | **Cloud KMS** over its REST API, using the VM's service account (no key file on disk). `MEDIA_KEK` as a stop-gap outside production, which production refuses. A fixed key in dev/test only. With no key, uploads fail closed |
| Store | `media-store/media-store.ts` | Disk backend: modes 0700/0600 private, 2750/0640 public; atomic writes; symlinks refused; uploads refused at 90% full. Encrypts `ingest/`, `private/` and `evidence/` automatically |
| Image processing | `media-store/image-processing.ts` (adds dependency **sharp**) | JPEG/PNG/WebP by content only, 20 MB, 40 MP, no animation. Auto-rotate, server-side crop, metadata (EXIF/GPS) stripped, a WebP master of at most 4096 px, display sizes per purpose, never enlarged |
| Real malware scanner | `storage/clamd-scanner.ts`, `MALWARE_SCANNER=clamd` | ClamAV over TCP (INSTREAM). Fails closed. Allowed in production |
| Table | migration `20261118100000_media_assets`, model `MediaAsset` | One row per image. Status `pending → ready / rejected → deleted`. Partial index for the worker queue only |
| Upload API | `media-store/media.controller.ts` | `POST /api/media/images` (202, queued), `GET/PATCH/DELETE /api/media/images/:id`. Owner only, per-user upload rate limit, at most 20 waiting per person |
| Worker | `media-store/media-worker.service.ts` | Every 2 s: claim (lease + SKIP LOCKED), scan, re-encode, store, mark ready. Raw upload deleted whatever the outcome. Purges deleted images every 5 min; sweeps orphaned quarantine files hourly |
| Account deletion | `account/account-deletion.service.ts` | Releases the person's images; the worker removes the files |
| Dev serving | `GET /media/v/…` (public sizes only) | Off on staging (`MEDIA_SERVE_PUBLIC=off`), where Caddy serves them |
| Staging hardening | `backend/Dockerfile`, `infra/server/old-gcp-vm/docker-compose.staging.yml`, `infra/proxy/Caddyfile` | API runs as uid 10001 with all capabilities dropped and `no-new-privileges`. A `clamav` service. Caddy serves only `/srv/media/public` (read-only) on `MEDIA_HOST` with nosniff, a sandbox CSP and immutable caching |
| VM setup | `infra/server/old-gcp-vm/setup-media-disk.sh` | Accounts, layout, ownership and modes, `nodev,nosuid,noexec`, and the snapshot schedule commands |

### Changes from Document 2

- **The wrapped data key is stored in the file's header, not in a database column.** It is the same protection (useless without KMS), works for files with no row (quarantine, resumes later), and means a database restore and a file restore can never disagree about a key.
- **One hourly snapshot schedule with 30-day retention**, instead of separate hourly and daily schedules: a Google Cloud disk takes only one schedule.

### Before deploying slice 1 to staging (in this order)

1. On the VM: `sudo bash infra/server/old-gcp-vm/setup-media-disk.sh`. The API will run as uid 10001 and needs the disk handed to it first.
2. In `~/i2hub-staging/.env`: `MEDIA_KEK=$(openssl rand -base64 32)`, and optionally `MEDIA_HOST`.
3. DNS: `media.staging.i2hub.in` (or your `MEDIA_HOST`) as an A record to 8.234.127.87.
4. Snapshot schedule: the gcloud commands the script prints.
5. Confirm staging holds no real user data (Document 2, F7).

## Remaining slices

| # | Slice | Contents |
|---|---|---|
| 2 | **Use the new images everywhere** | Profile photo, cover, org/institution logo and cover accept only our media URLs (`resolveOwnedUrl`), and base64 is refused. Web: crop tool + upload + poll. Feed, search and notifications return URLs, not base64. Post images (at most 5, order, captions, alt text) |
| 3 | **Move existing data** | Backfill script for base64 in `users`, `organizations` and `institutions` (backup first, dry-run report). Resumes from `bytea` to `private/documents/resume`, encrypted. Post attachments from the old `quarantine/clean/infected` areas to `private/documents/post-document` |
| 4 | **Links** | `post_links` and `link_previews` tables (`03-links-storage.md`), server validation, preview worker with SSRF protection, YouTube oEmbed, GitHub API, thumbnails in `link-previews/`. Replace the localStorage "Save Repo URLs" |
| 5 | **Private file serving** | Audit row per private download, 5-minute signed download links, per-account download alerts |
| 6 | **Production backend** | Cloud Storage backend for `RawMediaBackend`, buckets and IAM per Document 2 §4/§6, Delhi replica, KMS key ring, Privileged Access Manager entitlements |
| 7 | **Checks** | Restore test runbook, load test at 100k-user volumes, security test pass (upload abuse, SSRF, permissions) |

## Security fixes after the attacker review (18 Nov 2026)

| Weakness | Fix | Where |
|---|---|---|
| Images decoded inside the API process (a decoder exploit would reach the database password and the key) | Decoding moved to a separate **media-processor** container: same image, `node dist/media-processor/main`, no database password, no key, no media disk, read-only filesystem, all capabilities dropped, 1 GB memory and 64 processes cap. It sits on the `internal` network `media-net`, which only the API also joins, so it has no route to the internet. Calls are authenticated with `MEDIA_PROCESSOR_TOKEN`. If it is down, images wait; they are never accepted unprocessed | `media-store/image-processor.ts`, `media-processor/main.ts`, `infra/server/old-gcp-vm/docker-compose.staging.yml` |
| No HSTS on the media host | `Strict-Transport-Security` on every image | `infra/proxy/Caddyfile` |
| Hotlinking (other sites embedding our images) | Any request whose `Referer` is not our web host gets 403; requests with no Referer are allowed | `infra/proxy/Caddyfile` |
| Encryption key in `.env` | Move to Cloud KMS (steps below). The code already supports it (`MEDIA_KMS_KEY`) | Google Cloud |

Still open:
- **Images of private profiles and restricted posts**: these are to move behind the API (option A), done with the post-images slice.
- **Private-download audit**: slice 5.
- **Per-IP rate limit on the media host**: stock Caddy has none. It needs a custom Caddy build with a rate-limit module, or a load balancer with Cloud Armor in production.

### Before the next deploy

On the VM, add the processor token once:

```bash
cd ~/i2hub-staging && grep -q '^MEDIA_PROCESSOR_TOKEN=' .env || echo "MEDIA_PROCESSOR_TOKEN=$(openssl rand -hex 32)" >> .env
```

Without it, `docker compose` refuses to start and names the missing variable.

### Moving the key to Cloud KMS (replaces MEDIA_KEK)

Run where `gcloud` is signed in as a project owner. `<PROJECT>` is the staging project id, `<VM>` the staging VM name.

```bash
gcloud services enable cloudkms.googleapis.com --project=<PROJECT>
gcloud kms keyrings create i2hub-media --location=asia-south1 --project=<PROJECT>
gcloud kms keys create media-private-kek --keyring=i2hub-media --location=asia-south1   --purpose=encryption --rotation-period=90d --next-rotation-time=$(date -u -d '+90 days' +%Y-%m-%dT%H:%M:%SZ) --project=<PROJECT>
```

Use a **dedicated service account** for the VM that can only use this key:

```bash
gcloud iam service-accounts create i2hub-staging-api --display-name="I2HUB staging API" --project=<PROJECT>
gcloud kms keys add-iam-policy-binding media-private-kek --keyring=i2hub-media --location=asia-south1   --member=serviceAccount:i2hub-staging-api@<PROJECT>.iam.gserviceaccount.com   --role=roles/cloudkms.cryptoKeyEncrypterDecrypter --project=<PROJECT>
```

Attach it to the VM. The VM must be stopped, and the `cloud-platform` scope is needed for KMS:

```bash
gcloud compute instances stop <VM> --zone=asia-south1-a
gcloud compute instances set-service-account <VM> --zone=asia-south1-a   --service-account=i2hub-staging-api@<PROJECT>.iam.gserviceaccount.com --scopes=cloud-platform
gcloud compute instances start <VM> --zone=asia-south1-a
```

Then in `~/i2hub-staging/.env`:

```
MEDIA_KMS_KEY=projects/<PROJECT>/locations/asia-south1/keyRings/i2hub-media/cryptoKeys/media-private-kek
```

and redeploy.

- **Existing files:** files already encrypted with `MEDIA_KEK` must be re-encrypted (a small migration script, to write) or deleted. Staging holds test data only, so clearing `/srv/media/private` and `/srv/media/ingest` is acceptable there.
- **Turn on Data Access audit logs for Cloud KMS**, so every use of the key is recorded.
- **Known limit on a single VM:** every container that can reach the VM's metadata server can obtain the VM's token, and with it use the key. The media-processor cannot (it has no route out); the others can. In production, give the API its own identity instead: Cloud Run's per-service identity, or GKE Workload Identity.
