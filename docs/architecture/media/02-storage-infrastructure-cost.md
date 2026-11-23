# Media architecture · Document 2 of 6: Storage, infrastructure and cost

| | |
|---|---|
| Status | **Approved** 18 Nov 2026. You also chose to approve the remaining gates and start implementation; Documents 3–6 are replaced by the implementation notes in `IMPLEMENTATION.md` |
| Date | 18 November 2026 |
| Builds on | Document 1 (approved 18 Nov 2026): `01-requirements-current-state-compliance.md` |
| Scope | Where media bytes live (staging disk, production buckets), encryption and keys, backups, who can reach storage, monitoring, and the cost scenarios for setting budget ceilings |
| Out of scope | The upload/processing pipeline (Document 3), links and previews (Document 4), full security model and app permissions (Document 5), migration and rollout steps (Document 6) |
| Next document | Document 3 (upload and processing pipeline) starts only after this one is approved |

Labels follow Document 1: **Verified (code)**, **Verified (official)**, **Unverified**, **Confirmed**, **Recommendation**, **Assumption**. Prices are **list prices in USD, read on 18 Nov 2026**, and must be re-checked on the official pricing pages before a budget is fixed (§9).

---

## Summary for approval

| Area | What this document proposes |
|---|---|
| **Staging** | Media stays on the dedicated 30 GB disk at `/srv/media` (already mounted). A fixed folder layout, two service users, strict permissions, `nodev,nosuid,noexec`, non-root API, read-only Caddy, a disk-full guard, hourly snapshots to Delhi. |
| **Production** | Google Cloud Storage buckets in **Mumbai**, one per purpose (ingest, private, public, link previews, evidence), with a replica in **Delhi**. No bytes on a VM disk. The same object layout as staging, so code does not change between them. |
| **Encryption** | Private files (resumes, documents, image masters) are encrypted by the app with a per-file key, wrapped by a **Cloud KMS** key in Mumbai. Only the API's service account can unwrap. No human role holds decrypt permission. |
| **Access** | Four groups: Root, I2HUB Super Admin, I2HUB Sub-admin, Developer. Production access is time-limited and approved by someone else (§6). |
| **Backups** | Staging: hourly disk snapshots to Delhi. Production: object versioning + soft delete + replica bucket in Delhi. Monthly restore test. Meets option B (RPO 1 h, RTO 4 h). |
| **CDN (D11)** | **No CDN at launch.** Public images served from Mumbai through the media host. Re-decide after counsel answers question 7 and real traffic exists. |
| **Cost** | About **$130/month at 10,000 users** and **$600–700/month at 100,000 users** on the baseline workload; bandwidth is the largest item (§8). Proposed ceilings in §8.5. |

Decisions you approve with this document are listed in §10.

---

## 1. Design rules (from Document 1 and `AGENTS.md`)

1. **No bytes on local disk in production.** The VM disk is staging only (`AGENTS.md` rule 5; Document 1 launch blocker 2).
2. **All user data and media stay in India**: Mumbai primary, Delhi copy (Confirmed, D4).
3. **Usage-based pricing** (Confirmed, D3).
4. **Low maintenance**: the team rotates operations; prefer managed services (Confirmed, D5).
5. **Option B**: RPO 1 hour, RTO 4 hours, 99.5% uptime (Confirmed, D7).
6. **The same storage interface everywhere.** The code already has an `ObjectStorage` abstraction with a local implementation (**Verified (code)**, Document 1 §1.2). Staging uses the disk implementation, production a bucket implementation, with identical object keys.
7. **Private files never served directly by a web server or a public URL.** Only through the API with a permission check.

---

## 2. Object layout (same in staging and production)

Every stored file is addressed by an **asset id** (a random UUID, never a user id or a file name) and a **version** (so a changed crop or re-processing gets a new path and old cached copies never come back).

| Area | Path pattern | What lives there | Kept for |
|---|---|---|---|
| **ingest/incoming** | `ingest/incoming/<upload_id>` | Raw upload while it arrives | Minutes; deleted after it moves to quarantine |
| **ingest/quarantine** | `ingest/quarantine/<upload_id>` | Complete upload waiting for the malware scan and processing | Deleted after processing; anything older than 24 h deleted automatically |
| **private/masters** | `private/masters/<type>/<ab>/<cd>/<asset_id>.webp` | Cleaned full-size image (≤4096 px, metadata stripped), **encrypted** | Life of the post or profile item |
| **private/documents** | `private/documents/<type>/<ab>/<cd>/<asset_id>` | Post documents and resumes, **encrypted** | Life of the post or account |
| **public** | `public/v/<ab>/<cd>/<asset_id>/<version>/<size>.webp` (and `.jpg` fallback) | Display sizes of images already shown in the app | Life of the item |
| **link-previews** | `link-previews/<ab>/<cd>/<preview_id>/<size>.webp` | Thumbnails fetched for link cards (Document 4) | Refreshed or removed per Document 4 |
| **evidence** | `evidence/<case_id>/<asset_id>` | Files held for a legal request or abuse report | As counsel advises (D9); never automatic |
| **tmp** | `tmp/` | Worker scratch space | Cleared on start and hourly |

- `<type>` is one of `post-image`, `post-document`, `avatar`, `cover`, `org-logo`, `org-cover`, `inst-logo`, `inst-cover`, `resume`.
- `<ab>/<cd>` are the first four hex characters of the asset id. On a disk this keeps directories small; in a bucket it costs nothing and keeps the paths identical.
- **Display sizes** (**Recommendation**, finalised in Document 3): `160` (avatars, logos), `480`, `960`, `1600` px wide; WebP with a JPEG fallback only where needed.
- **What is not in the path:** user names, emails, original file names. The original file name, owner, type and checksum live in the database row for the asset.

---

## 3. Staging: the `/srv/media` disk

### 3.1 Current state

| Item | State | Label |
|---|---|---|
| Disk | `/dev/sdb`, 30 GB, 31 MB used, mounted at `/srv/media` | Confirmed (your `df` output) |
| Container mount | Bind-mounted into the API as `/app/media` (`POST_ATTACHMENTS_DIR`) | Verified (code) |
| API container user | **root**: the `identity-access` production Dockerfile stage has no `USER` line | Verified (code) |
| Web container user | `node` | Verified (code) |
| Caddy | `caddy:2-alpine`; mounts only its Caddyfile and data/config volumes, so it cannot see media today | Verified (code) |

### 3.2 Target layout and permissions

```
/srv/media                                   root:root           0711
├── ingest/                                  i2hub-media         0700
│   ├── incoming/                            i2hub-media         0700
│   └── quarantine/                          i2hub-media         0700
├── private/                                 i2hub-media         0700
│   ├── masters/<type>/<ab>/<cd>/            i2hub-media         0700  (files 0600)
│   └── documents/<type>/<ab>/<cd>/          i2hub-media         0700  (files 0600)
├── public/                                  i2hub-media:i2hub-web  2750  (files 0640)
│   └── v/<ab>/<cd>/<asset_id>/<version>/
├── link-previews/                           i2hub-media:i2hub-web  2750  (files 0640)
├── evidence/                                i2hub-media         0700
└── tmp/                                     i2hub-media         0700
```

| Account | uid / gid | Used by | Can do |
|---|---|---|---|
| `i2hub-media` | uid **10001** | API container and media worker | Read and write everything under `/srv/media` |
| `i2hub-web` | gid **10002** | Caddy | **Read only** `public/` and `link-previews/` (setgid `2750` makes new files inherit the group) |

- **`0711` on the root folder** lets the two service accounts pass through without being able to list what is there.
- **No world access anywhere** (`o-rwx`), so other users on the VM, including developers who SSH in without `sudo`, cannot read media.
- Developers who have `sudo` on staging can still read the disk; that is why staging holds **test data only** (§6.4).

### 3.3 Mount and container hardening

| Control | Setting | Why |
|---|---|---|
| Mount options | `nodev,nosuid,noexec` in `/etc/fstab` | Nothing uploaded can be run as a program from this disk |
| API user | Run as `10001:10001` (add `USER` to the Dockerfile; Document 6) | A flaw in the API does not get root on the host |
| API capabilities | `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, read-only root filesystem with `/tmp` as tmpfs | Limits what an attacker can do inside the container |
| API media mount | `/srv/media:/app/media` read-write | Only the API writes media |
| Caddy mounts | `/srv/media/public:/srv/public:ro` and `/srv/media/link-previews:/srv/link-previews:ro` only | Caddy can never see private files, even if misconfigured |
| Malware scanner (ClamAV) | **No disk mount.** The API streams the file to it over the internal network | The scanner cannot read anything else |
| Scanner unavailable | Upload stays in quarantine and the user sees "processing failed, try again" | **Fails closed** (Document 1 launch blocker 3) |

### 3.4 Serving from staging

- Public images: Caddy on a **separate media host name** (for staging, e.g. `media.staging.i2hub.in`; name to confirm), so no I2HUB login cookie is ever sent with an image request.
- Headers on every media response: `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: same-site`, and `Cache-Control: public, max-age=31536000, immutable` (safe because every change gets a new version path).
- Caddy serves only `.webp` and `.jpg` from `public/`; anything else returns 404.
- Private files: `GET` through the API only, which checks permission, writes an audit row, then streams the decrypted file. A short-lived **signed link (5 minutes)** is issued for downloads so the browser can download without exposing the session token.

### 3.5 Disk-full guard and growth

| Threshold | Action |
|---|---|
| 70% used | Warning alert to the duty developer |
| 85% used | Urgent alert; plan to grow the disk |
| 90% used | API refuses new uploads with a clear message; reads keep working |

Staging holds test data, so 30 GB lasts a long time. The disk can be grown online in Google Cloud without unmounting (**Unverified** for this VM's disk type; check before relying on it).

### 3.6 Staging backups

- **Hourly snapshot schedule** on the `/srv/media` disk, stored in **Delhi (`asia-south2`)**.
- Keep hourly snapshots for **2 days**, daily for **30 days**.
- PostgreSQL backups are covered by the database roles plan and Document 6; media and database restores must be tested **together**, because a media file without its database row (or the reverse) is useless.
- **Monthly restore test**: restore the latest snapshot to a new disk, mount it on a throwaway VM, open five random files, record the time taken.

### 3.7 Limits of the staging design

This disk works only while there is **one API server**. Two API servers cannot share it safely, and a lost VM zone loses access until restored from a snapshot. That is acceptable for staging and is why production uses buckets (§4).

---

## 4. Production: Google Cloud Storage

The production cloud is chosen after staging (Confirmed, D4). This section designs it on **Google Cloud**, since that is where staging runs; if another cloud is chosen, the same layout maps to that cloud's object store.

### 4.1 Buckets

| Bucket (names are examples) | Holds | Public? | Lifecycle |
|---|---|---|---|
| `i2hub-prod-media-ingest` | `ingest/incoming`, `ingest/quarantine` | No | Delete objects older than **1 day** |
| `i2hub-prod-media-private` | `private/masters`, `private/documents` | No | Soft delete **7 days**; versioning on; non-current versions deleted after **30 days** |
| `i2hub-prod-media-public` | `public/` | **No direct public access** (§4.3) | Soft delete 7 days; versioning on; non-current versions deleted after 30 days |
| `i2hub-prod-link-previews` | `link-previews/` | No direct public access | Delete after **90 days** unless refreshed (Document 4) |
| `i2hub-prod-media-evidence` | `evidence/` | No | No automatic deletion; per-object holds set by the legal process |
| `i2hub-prod-media-replica` (Delhi) | Copy of private + public | No | Same as source |

All buckets:
- Location **`asia-south1` (Mumbai)**, except the replica in **`asia-south2` (Delhi)**.
- **Uniform bucket-level access** (no per-file permissions).
- **Public access prevention enforced** by an organisation policy, so no bucket can ever be made public by mistake.
- Storage class **Standard** for everything at launch. Images older than a year are still viewed (profile photos, old posts), so colder classes are not worth their retrieval fees yet; revisit with real access data.

### 4.2 Copy to Delhi

Option B needs the data to survive the loss of the Mumbai region and to be restorable within 4 hours.

| Option | How | Notes |
|---|---|---|
| **A. Replica bucket in Delhi with event-driven copy** | Storage Transfer Service copies each new or changed object to `i2hub-prod-media-replica` | **Recommendation.** Copy delay is usually minutes, within the 1-hour RPO. Availability for the Mumbai→Delhi pair to be confirmed during staging (**Unverified**) |
| B. Dual-region bucket covering Mumbai and Delhi | One bucket stored in both regions | Simpler if Google offers this pair; **Unverified** whether a Mumbai+Delhi dual-region is available |
| C. Nightly copy job | Scheduled transfer | Does not meet the 1-hour RPO; rejected |

Deleting a file from the primary must also delete it from the replica (DPDP erasure, D8 gate 4). The copy is configured to propagate deletions, and Document 6 tests it.

### 4.3 Serving

- **Public images**: served through an HTTPS load balancer on the media host (e.g. `media.i2hub.in`) with the bucket as a backend. Users never get a `storage.googleapis.com` URL, so the bucket stays private and can be moved later.
- Same headers as staging (§3.4).
- **Private files**: only through the API. The API reads the object with its own service account, decrypts it (§5), checks permission and writes the audit row. Signed bucket URLs are **not** used for private files, because they would hand out the encrypted bytes, not the readable file.
- **No CDN at launch** (§7).

### 4.4 Processing

Image re-encoding and the malware scan run in a **worker** separate from the API, reading from `ingest/quarantine` and writing to `private`/`public` (details in Document 3). Candidates: a Cloud Run job or a small VM with ClamAV. Both are costed in §8 as the same line.

### 4.5 Scale check (100,000+ users)

| Concern | At baseline, 100k users | Fits? |
|---|---|---|
| New objects per month | 120k images × ~6 objects (master + 4 sizes + JPEG fallback where needed) + 15k documents ≈ **750k** | Yes: buckets have no practical object limit |
| Upload bursts | 1% of 30k active online ≈ 300 users; a few dozen uploads per minute at peak | Yes, if the worker queue absorbs bursts (Document 3) |
| Reads | ~18M image views per month ≈ 7 per second average, maybe 70/s at peak | Yes for a bucket behind a load balancer |
| Disk on any VM | **None** (production) | Meets rule 5 |

Not measured: these are estimates from the Document 1 baseline, not load tests. Document 6 includes a load test.

---

## 5. Encryption and keys

### 5.1 Layers

| Layer | Covers | Who can read without it |
|---|---|---|
| Google's default encryption at rest | Every bucket and disk, automatically | Anyone with bucket read permission (Google decrypts transparently) |
| **App-level encryption (proposed)** | `private/masters`, `private/documents`, `evidence` | **Nobody** without permission to use the KMS key |
| TLS | All traffic to users and between services | — |

Public display images are **not** app-encrypted: they are already visible in the app, and encrypting them would stop the media host from serving them.

### 5.2 How app-level encryption works (envelope encryption)

1. For each private file the API creates a random **data key** (AES-256-GCM).
2. The file is encrypted with the data key before it is written to storage.
3. The data key is sent to **Cloud KMS** to be **wrapped** (encrypted) by the master key `media-private-kek`. KMS never sees the file.
4. The wrapped data key is stored in the asset's database row. The plain data key is discarded.
5. To read, the API asks KMS to unwrap the data key, decrypts the file in memory, and streams it to the user.

Copying files from the disk, a bucket or a backup gives only scrambled bytes. Copying the database gives only wrapped keys. Reading anything requires **both** the data **and** permission to use the KMS key, and that permission belongs only to the API's service account.

### 5.3 Key setup

| Item | Value |
|---|---|
| Key ring | `i2hub-media`, location **`asia-south1`** (Mumbai) |
| Key | `media-private-kek`, symmetric, software protection level |
| Rotation | Automatic every **90 days**; old versions kept so older files still decrypt |
| Who can encrypt/decrypt | **Only** the API service account (and the media worker's service account) |
| Who can administer | Super Admins can view key metadata; changing permissions needs Root (§6.2) |
| Key destruction | Disabled except through Root + Super Admin; Google's scheduled-destruction delay applies |
| Staging | A **separate** key ring in the staging project. Staging keys can never read production data |
| Delhi copies | Wrapped keys travel with the database; the key ring is in Mumbai. If Mumbai is down, decryption waits for it or for a key in Delhi. **Decision for Document 5:** add a second key in Delhi so restores do not depend on Mumbai |

Hardware-backed keys (Cloud HSM) are **not** proposed at launch; the software level meets the threat described here at a fraction of the cost.

### 5.4 Cost of encryption

About **$1–3 a month** at 100k users (one key, a few versions, and a few hundred thousand wrap/unwrap calls). See §8.

---

## 6. Who can reach storage

### 6.1 Groups (Confirmed 18 Nov 2026)

| Group | Members | Day-to-day | Can request |
|---|---|---|---|
| `i2hub-root` | 1 (founder) | **Nothing.** Used only in a disaster; hardware security key; sign-in alerts all Super Admins | — |
| `i2hub-superadmins` | 1–2 | Approve requests, manage permissions, read audit logs, view key metadata | One user's file for a legal request or investigation (approved by Root or the other Super Admin, 1 hour) |
| `i2hub-subadmins` | Ops rotation | Read-only monitoring: dashboards, health, error logs without user content | Server logs, restart a service, SSH to production (approved by a Super Admin, 2 hours) |
| `i2hub-developers` | Whole team | **Staging only** | Nothing in production |

Rules:
- Nobody approves their own request.
- Approved access expires automatically (Google Cloud **Privileged Access Manager**; pricing to confirm, §9).
- **No group holds KMS decrypt.** Granting it needs Root plus a Super Admin and alerts everyone.
- Audit logs go to a **separate log project** with a locked retention period that admins cannot shorten.

### 6.2 Production permissions by role

| Resource | API service account | Worker service account | Sub-admin (with approval) | Super Admin | Root |
|---|---|---|---|---|---|
| Ingest bucket | Write | Read, delete | — | — | Break-glass only |
| Private bucket | Read, write, delete | Write | — | Bucket settings only | Break-glass only |
| Public bucket | Read, write, delete | Write | — | Bucket settings only | Break-glass only |
| Evidence bucket | Write (on report) | — | — | Read with approval (§6.1) | Break-glass only |
| KMS key | Encrypt, decrypt | Encrypt | — | View metadata | Grant (with a Super Admin) |
| Production VMs / services | — | — | SSH, restart (2 h) | Approve | Break-glass only |
| Audit log project | Write | Write | Read | Read | Retention set once |

### 6.3 Perimeter

- **VPC Service Controls** around the production project: even with valid permissions, data in the buckets and key cannot be copied to a project outside I2HUB.
- **Identity-Aware Proxy (IAP)** for SSH: no open SSH port; sign-in with two-factor authentication.
- **Data Access audit logs** turned on for Cloud Storage and Cloud KMS (they are off by default for Storage; **Unverified** default for this organisation, check during setup).

### 6.4 Staging

- Staging is a **separate Google Cloud project** with its own buckets/disk and keys.
- Staging must hold **test data only**. Before this design is implemented on staging, check whether any real user data exists there and remove or anonymise it (Document 6, step 1).
- SSH to the staging VM: Super Admins and Sub-admins. Developers deploy through the pipeline.

### 6.5 Alerts

Sent to the Super Admins (not to the person being watched):

- any human reading a private or evidence object, or using the KMS key;
- any SSH session to production, and any Root sign-in;
- more than an agreed number of private-file downloads by one account in an hour (threshold set in Document 5);
- any change to bucket permissions, key permissions, logging or the perimeter;
- disk thresholds (staging) and failed copy to Delhi (production).

---

## 7. CDN decision (D11)

Document 1 found a conflict: "all data stays in India" versus "a CDN is acceptable". Google Cloud CDN caches at edge locations worldwide and does not offer an India-only setting (**Unverified**: no official statement found either way in this pass; to confirm).

| Option | For | Against |
|---|---|---|
| 1. CDN for public images only, after counsel agrees | Faster for users far from Mumbai; less load on the origin | Copies of profile photos and post images cached outside India; needs counsel |
| 2. CDN with India-only edges | Speed inside India, data stays in India | No confirmed provider option; may cost more |
| **3. No CDN at launch** | Simplest; data clearly stays in India; cost is about the same (internet egress from Mumbai and CDN egress to India are both around $0.11–0.12/GB, §8.2) | Slower for users outside India; more load on the media host |

**Recommendation: option 3 at launch.** Most users are expected in India, close to Mumbai, so the speed gain is small and the cost is similar. Re-decide when counsel answers question 7 and real traffic shows where users are. Because public paths are versioned and served from our own media host name, adding a CDN later is a configuration change, not a migration.

---

## 8. Cost scenarios

### 8.1 Assumptions

- Workload: Document 1 §5.3. Storage per registered user per month = active share × (images × stored size + documents × document size). Baseline: 0.3 × (4 × 2 MB + 0.5 × 3 MB) = **2.85 MB**.
- **Stored total = 12 months of uploads at that user count** (simplification: a full year of activity at that size).
- **Average image delivered = 150 KB** (a WebP display size). **Assumption**; Document 3 measures it.
- Replica in Delhi = the same storage again.
- 10% extra for soft delete and old versions.
- Exchange rate ignored: all figures USD.

### 8.2 Unit prices used (list prices, read 18 Nov 2026)

| Item | Price used | Label |
|---|---|---|
| Standard storage, Mumbai and Delhi | **$0.0253 per GB-month** (older pages show $0.023) | Read on the official page via search results; **confirm** |
| Internet egress from Mumbai, Premium tier, to Asia | **~$0.12 per GB** (first TB), lower above 10 TB | **Unverified** (third-party figure; the official page excerpt lacked the number) |
| Cloud CDN egress to India (only if a CDN is chosen) | ~$0.11 per GB (first 10 TB) | **Unverified** (third-party) |
| Storage write operations (Class A) | $0.05 per 10,000 | **Unverified**; confirm |
| Storage read operations (Class B) | $0.004 per 10,000 | **Unverified**; confirm |
| Copy Mumbai → Delhi | $0.02–0.08 per GB (range used) | **Unverified** |
| Cloud KMS software key version | ~$0.06 per month | Official page via search |
| Cloud KMS operations | $0.03 per 10,000 | Official page via search |
| Privileged Access Manager | Assumed **$0** (IAM is free; PAM not confirmed) | **Unverified** |
| Worker VM / Cloud Run (scan + resize) | ~$60 per month | **Assumption** (2 vCPU, 4–8 GB RAM for ClamAV) |
| Logging and monitoring | ~$10 per month at this size | **Assumption** |

### 8.3 Monthly cost by scenario

| Line | 10k users, baseline | **100k users, baseline** | 100k, conservative | 100k, high growth |
|---|---|---|---|---|
| New storage per month | 29 GB | 285 GB | 66 GB | 1,440 GB |
| Stored total (12 months) | 0.34 TB | 3.4 TB | 0.8 TB | 17 TB |
| Storage, Mumbai | $9 | $87 | $20 | $437 |
| Replica, Delhi | $9 | $87 | $20 | $437 |
| Soft delete / old versions (+10%) | $2 | $17 | $4 | $87 |
| Copy to Delhi | $1 | $6–23 | $1–5 | $29–115 |
| Data delivered to users | 315 GB | 3,150 GB | 960 GB | ~13,700 GB |
| Egress | $38 | $378 | $115 | ~$1,550 |
| Storage operations | $1 | $11 | $3 | $35 |
| KMS | $1 | $2 | $1 | $5 |
| Worker (scan + resize) | $60 | $60 | $60 | $120 (two workers) |
| Logging / monitoring | $10 | $10 | $10 | $25 |
| **Total (approx.)** | **~$130** | **~$660–680** | **~$235–240** | **~$2,700–2,800** |

What this shows:
- **Bandwidth (egress) is the biggest cost** at scale, more than storage. Smaller display images and good caching headers matter more than storage class.
- The **Delhi replica doubles storage cost**; it is what option B and the India rule require.
- Encryption is close to free.

### 8.4 Staging cost

The 30 GB disk, its snapshots and the existing VM: a few dollars a month for the media part (disk and snapshot list prices **Unverified**; check the staging project's billing report). Staging has no replica bucket and little egress.

### 8.5 Proposed budget ceilings (D3)

Set as **Google Cloud budget alerts** (they warn; they do not stop services):

| Environment | Ceiling (media only) | Alerts at |
|---|---|---|
| Staging | **$50 / month** | 50%, 90%, 100% |
| Production at launch (up to ~10k users) | **$250 / month** | 50%, 90%, 100% |
| Production at 100k users | **$900 / month** | 50%, 90%, 100% |

Each step is about one-third above the baseline estimate, to absorb price changes and the upper-end assumptions. If high-growth numbers appear, the alert at 90% triggers a review before the bill does. **Your decision (D3).**

---

## 9. Facts to confirm before implementation

| # | Item | How |
|---|---|---|
| F1 | Storage, egress, operations and copy prices (§8.2) | Google Cloud pricing pages and the billing calculator; update §8 |
| F2 | Whether Mumbai+Delhi is available as a dual-region, or Storage Transfer event-driven copy supports the pair (§4.2) | Google Cloud documentation; test on staging |
| F3 | Privileged Access Manager availability and price for our organisation | Google Cloud console and documentation |
| F4 | Whether Cloud CDN can restrict edges to India (§7) | Google Cloud documentation or sales |
| F5 | Data Access audit log defaults for Storage and KMS | Organisation settings during setup |
| F6 | Online resize of the staging data disk | Google Cloud documentation for the disk type |
| F7 | Whether staging holds any real user data | Query staging databases and `/srv/media`; report counts only |

None of these change the design; they change numbers or the copy method.

---

## 10. Decisions for approval gate 2

| ID | Decision | Proposal | Status |
|---|---|---|---|
| D12 | Staging media layout, accounts and hardening (§3) | As written | **Approved** 18 Nov 2026 |
| D13 | Production storage on Cloud Storage buckets per purpose, Mumbai + Delhi replica (§4) | As written; copy method per F2 | **Approved** 18 Nov 2026 |
| D14 | App-level envelope encryption with Cloud KMS for private files (§5) | As written | **Approved** 18 Nov 2026 |
| D15 | Access groups and permissions (§6) | As written; names of Root and Super Admin members still needed | **Approved** 18 Nov 2026 |
| D11 | CDN | **No CDN at launch** (option 3), re-decide after counsel | **Approved** 18 Nov 2026 |
| D3 | Budget ceilings | §8.5 | **Approved** 18 Nov 2026 |
| D16 | Approve Document 2 | — | **Approved** 18 Nov 2026 |

Still open after this document: counsel's answers (D9), the people named for Root and Super Admin, and facts F1–F7.

---

## 11. Sources

Official (read through search results on 18 Nov 2026; confirm on the page before budgeting):

- Google Cloud Storage pricing: <https://cloud.google.com/storage/pricing>
- Cloud Key Management Service pricing: <https://cloud.google.com/kms/pricing>
- Network Service Tiers pricing: <https://cloud.google.com/network-tiers/pricing>
- Cloud CDN pricing: <https://cloud.google.com/cdn/pricing>
- IAM pricing: <https://cloud.google.com/iam/pricing>

Third-party (used only where marked **Unverified**):

- egresscost.com Cloud CDN pricing summary: <https://egresscost.com/gcp/cloud-cdn-pricing>

Internal:

- `docs/architecture/media/01-requirements-current-state-compliance.md`
- `AGENTS.md`, `docs/engineering-baseline.md`
- `infra/server/old-gcp-vm/docker-compose.staging.yml`, `backend/Dockerfile`, `frontend/web/Dockerfile`
- `docs/architecture/database-access-roles-plan.md`
