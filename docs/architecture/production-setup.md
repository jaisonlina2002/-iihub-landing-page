# I2HUB: production set-up plan

What changes between staging (one Hostinger server, Docker Compose) and
production (100,000+ users at launch). Decisions and open questions as of
22 Nov 2026. Staging stays on Compose until this is built.

## 1. Uploads: scanned and processed before they reach our servers

Decided with the PM, 22 Nov 2026.

```
Browser ──(signed upload link: 5 min, one file, size and type fixed)──► object storage "ingest" bucket
                                                                           │
                                                       managed malware scan on the bucket
                                                                           │
                                   clean ──► processing (sandbox function) ──► "clean" bucket ──► CDN (signed links)
                                   infected ──► deleted, author told, audit_log row
```

- The API only issues the signed upload link after its checks (who may
  upload, size, type, rate limit). File bytes never pass through the API, the
  workers or a server disk.
- Scanning: AWS GuardDuty Malware Protection for S3, Microsoft Defender for
  Storage, or a ClamAV function on the bucket (what AEMS 10.1 specifies).
  Chosen with the cloud provider.
- Pictures are still redrawn (decode, crop, strip GPS/EXIF, new WebP): the
  processor becomes a sandboxed function with no secrets and no network,
  exactly as the processor container is today.
- PDFs and Office files: decision needed on rebuilding them as clean copies
  (content disarm and reconstruction). Until then, the scan is the only
  protection for documents.
- Downloads: short-lived signed CDN links after the access check (post
  visibility, NDA), never streamed through the API.
- At rest: envelope encryption with keys in a KMS, for images and documents.
- Every upload, rejection and deletion writes an `audit_log` row.
- Infected files: deleted after 30 days at most; account deletion reaches
  them (DPDP).

Why: no 50 MB requests tying up the API, no RAM-disk limit, scales without
our servers, and an unscanned file never sits on a machine that holds
secrets.

## 2. Compute

- Managed Kubernetes, 3 or more nodes (or k3s on 3 servers). Manifests in
  `infra/k8s`, tested in CI before the move.
- `core` and `async` stay separate, so API copies scale on their own and
  background work never slows requests.
- Gateway (APISIX) and proxy as today; HSTS/CSP on every host.

## 3. Data

- Managed Postgres (with PgBouncer) and backups with point-in-time recovery.
- Mongo: managed, or notifications moved to Postgres (open: against ADR 0001).
- Redis: managed.
- NATS JetStream: 3-node cluster.
- Search (Meilisearch) as in `system-design.md`.
- Nightly off-site backups and a tested restore.

## 4. Open decisions

| Decision | Owner |
|---|---|
| Cloud provider for storage, scanning and Kubernetes | PM |
| Rebuild PDFs and Office files (content disarm) | PM |
| Mongo kept or notifications moved to Postgres | PM |
| Staging databases: containers (recommended) on a growable data disk | PM |

## 5. Staging-only settings to replace in production

- **OpenSearch TLS certificate**: staging uses the OpenSearch image demo certificate with `OPENSEARCH_TLS_INSECURE=true`. Production must mount a real CA, set `OPENSEARCH_CA_PATH`, and leave `OPENSEARCH_TLS_INSECURE` false/unset so the backend verifies the search engine certificate.
