# Media architecture · Document 5: Media pipeline, backup and recovery plan

**Date:** 26 Nov 2026
**Status:** assessment complete. Phases 0.5 and 1 implemented on `milestone-3` (26 Nov), see the update below.

> **Update, 26 Nov (server investigation).** The "ClamAV rejects attachments"
> report was not a false positive. ClamAV answered clean; the move from the
> waiting area (a RAM disk) to the media disk then failed with `EXDEV`, which
> the scan worker treated as a scanner outage. No post attachment or logo ever
> reached the clean area on Hostinger, and each deploy emptied the RAM disk.
> Fixed: the waiting area is `system/ingest` on the media disk,
> `LocalObjectStorage.move()` copies safely on `EXDEV`, a failed move is a
> `storage_error` (not an outage), and `i2hub-alert` checks the upload queue.
> Also found: `setup-clamav.sh` restarted only `clamav-daemon`; clamd is
> socket-activated on Ubuntu, so the socket unit must restart too, or TCP 3310
> stays open. Fixed in the script, which now verifies both.
**Code checked:** `origin/development` (`591418bb`), plus branch `fix/media-first-step` (`7edf5211`, not merged)
**Live server:** Hostinger staging, read-only commands. It runs images built from `5092f586`.
**Baseline:** `docs/architecture/media/04-gap-audit-2026-11-26.md`
**Proposed location in the repo:** `docs/architecture/media/05-media-pipeline-and-backup-plan-2026-11-26.md`, with one README row added. Not created yet.

**Evidence labels:**

| Label | Meaning |
|---|---|
| **[code]** | Read in the source at the commit named |
| **[server]** | Read on the Hostinger server |
| **[doc]** | From the existing design documents |
| **[assumption]** | Not verified |
| **[decision]** | Yours or counsel's, open |

---

## 0. Corrections to the task's baseline (read first)

The task description states several things as established facts. Six of them are wrong or out of date:

| Task statement | Actual state | Evidence |
|---|---|---|
| "Backend communicates with ClamAV through `/run/clamd/clamd.sock`, group `i2hub-scan`" | **Not live.** That change exists only on branch `fix/media-first-step` (not merged, not deployed). The server still runs clamd on **TCP 3310** (`TCPSocket 3310`, open to 172.16.0.0/12), `LocalSocket /var/run/clamav/clamd.ctl` mode **666**, and `/srv/clamd` doesn't exist | [server] `/etc/clamav/clamd.conf`, `ss -ltnp` |
| "`MaxThreads 12`" (as current) | Correct today. The branch lowers it to 4 once applied | [server] |
| "Admin abuse handling goes in the **existing** platform-admin Reports module" | **There is no Reports module.** The admin backend today is 4 routes (`backend/apps/admin-service/platform/`). Reports exists only as a plan in `docs/architecture/admin-panel/00-admin-requirements-answers.md` (C1 #6), not yet approved | [code] |
| "RPO and RTO targets: unresolved" | **Already confirmed** in Doc 1 decision D7: **RPO 1 h, RTO 4 h, 99.5%**. A daily backup gives RPO 24 h, so either the target or the method has to change. That's the real decision | [doc] `01-requirements…` §9 D7 |
| "Off-server provider: no assumption" | Doc 1 D4 already confirmed **"all data in India, backups to Delhi"**. That limits the provider choice (§15) | [doc] |
| "ClamAV-confirmed infected files: 60 days" | That's the approved target. **The code still purges after 30 days** (`SCANNED_RETENTION_DAYS = 30`), and images and resumes keep nothing at all | [code] |

**Process issue: implementation has started without approval.** The scratch worktree that holds `fix/media-first-step` currently has **uncommitted Phase 1 code**:
- new migration `20261126120000_media_quarantine_preservation`;
- `quarantine-reconciler.ts`;
- `scanWithDetails()` in `clamd-scanner.ts`;
- changes to all 4 scan services and to `schema.prisma`.

This was done by another agent after the task said "read-only first". It lives in a temporary folder that gets cleared. Pause it, then review it against §8–§10 below before anyone continues.

**Branch CI:** run 45801839351 on `7edf5211` failed **only** on the known flaky test `profile-setup.http.spec.ts` (resume autofill); 1,050 other tests passed. The same test failed and then passed on a rerun earlier today.

---

## A. Executive summary

**Working well, and to keep:**
- Upload validation by content: images 20 MB / 40 MP / no animation; documents through ZIP and PDF parsers with bounds.
- An isolated processor: no secrets, internal network only, read-only, 1 GB, 64 processes.
- Re-encoding to WebP with EXIF and GPS removed.
- A fail-closed ClamAV client over INSTREAM.
- Lease-based scan queues with back-off and a 3-day stall.
- Signed, expiring image links checked by the API (`forward_auth`).
- A separate media host with strict headers and a hotlinking block.
- `i2hub-alert` already watches disk use and signature age.

**Unsafe or missing, in order of harm:**
1. **No off-server and no encrypted backup.** Two plaintext sets from 20 Nov sit on the same disk as the data. Doc 1's RPO of 1 h is unmet.
2. **Infected originals are not preserved:**
   - images (`media_assets`) and resumes: deleted at detection;
   - attachments and logos: moved to `system/ingest/infected`, which is on the **1 GB RAM disk**, so they're lost on any restart;
   - every case: purged at 30 days, not the approved 60;
   - no SHA-256, signature name or definition version stored anywhere.
   Staging shows **8 `post_attachments` rows in `failed`**. In this code `failed` means a missing or unreadable file, which fits files lost from the RAM disk. **[assumption]**: check the rows' `last_scan_error`.
3. **No abuse reporting, takedown, evidence hold or hash blocking**: nothing in the code.
4. **The ClamAV lock-down isn't live** (§0).
5. **Not every private download is audited** (fixed on the branch; not merged).

**Priority:**
1. Merge and deploy the branch (lock-down, CPU cap, download audit).
2. **Durable infected quarantine with evidence.**
3. **Encrypted off-server backups with a coordinated boundary.**
4. A full restore drill.
5. Abuse handling, once the admin panel's Reports module is approved.

---

## B. Current-state matrix

Status values: **Implemented**, **Partial**, **Missing** (confirmed), **Verify** (needs a check), **Decision**.

| # | Requirement | Evidence | Status |
|---|---|---|---|
| B1 | Image uploads validated by content, 20 MB / 40 MP, min side 64, no animation | [code] `media-service/media-store/image-processing.ts` `IMAGE_RULES`, `sharp({limitInputPixels, animated:false, failOn:'error'})`; multer `files:1, fields:3, parts:4` (`media-store.module.ts:74`) | Implemented |
| B2 | Attachments 50 MB; pdf, docx, pptx, xlsx, png, jpg, webp, zip, csv; declared type is a hint only | [code] `post-service/post/attachments/attachment-policy.ts`, `media-service/media/upload-guard.ts` (magic bytes, head/tail sniff) | Implemented |
| B3 | Resumes 5 MB, PDF/DOCX | [code] `profile/resume/resume-text.ts` `RESUME_UPLOAD` | Implemented |
| B4 | ZIP / OOXML bombs: 2,000 entries, 200 MB unpacked, ratio 100 | [code] `media/zip-inspection.ts` `ZIP_LIMITS` | Implemented. Whether it covers DOCX/PPTX/XLSX: **Verify** |
| B5 | PDF parser: 20,000 objects, 32 MB decoded, depth 64 | [code] `media/pdf-syntax.ts` `LIMITS` | Implemented |
| B6 | PDF page count limit | none found | **Missing** |
| B7 | SVG / GIF / HEIC refused | [code] magic-byte allowlist (`image-processing.ts:59`), `animated:false` | Implemented (refused). HEIC from iPhone untested: **Verify** |
| B8 | Gateway body limits: 50 MB on 4 upload routes, 2 MB elsewhere | [code] `infra/gateway/apisix.yaml` | Implemented |
| B9 | Scanner fails closed; `unavailable` never publishes | [code] `libs/storage/clamd-scanner.ts`, `scan-queue.ts` (retry, then `stalled` after 3 days) | Implemented |
| B10 | One scanner for every category | [code] `MALWARE_SCANNER` provider, used by media assets, attachments, resumes and logos | Implemented |
| B11 | ClamAV reachable only by scanning containers | [server] TCP 3310 open to every Docker network | **Missing live.** Fixed on the branch (not deployed) |
| B12 | Infected originals preserved, 60 days, with evidence | [code] images and resumes deleted; attachments and logos to RAM disk; 30-day purge; no evidence columns | **Missing** |
| B13 | SHA-256 and scanner version recorded | [code] no columns (only `resume_imports.checksum`) | **Missing** |
| B14 | Processor isolation | [code] compose `processor`: uid 10001, `read_only`, `cap_drop ALL`, `no-new-privileges`, `mem_limit 1g`, `pids_limit 64`, `media-net` internal, token | Implemented. CPU cap only on the branch |
| B15 | Processing timeouts | [code] image call 60 s (`image-processor.ts:82`), resume child 20 s (`resume-process.ts:17`) | Implemented |
| B16 | Quarantine capacity | [code] `ingest` tmpfs `size=1g`, shared by core and async | Partial: no back-pressure; lost on restart |
| B17 | Public delivery only of approved variants | [code] Caddy path regex (`.webp` display sizes only), `forward_auth /media/verify`, nosniff, sandbox CSP, HSTS, hotlink 403 | Implemented |
| B18 | Private downloads authorised and `no-store` | [code] `profile.controller.ts:141`, `applications.controller.ts:95`, `post-attachments.controller.ts:61`, `feed.controller.ts:189`; all refuse non-`clean` | Implemented |
| B19 | Download audit | [code] only `document_download` (NDA path). Branch adds `resume_download`, `attachment_download` | Partial (branch) |
| B20 | Media-host rate limit | [code] Caddy media host has none; APISIX isn't in front of it | **Missing** |
| B21 | Organisation logos in one system | [code] **two live systems.** `LogoCard.tsx` (org settings → account) uses `/api/org/logo` → `org_logos` (2 MB, its own scan queue). `OrgImagePicker.tsx` uses the image pipeline (`media_assets`, purpose `org-logo`) | **Decision**: which one the public page shows needs checking |
| B22 | Account deletion reaches files | [code] `account-deletion.service.ts`: attachment rows deleted (files swept), resume file removed after commit, images released then purged by the worker | Implemented |
| B23 | Retention per category | [doc] Doc 1 §8 matrix incomplete; counsel questions open | **Decision** |
| B24 | Under-18 media | [code] search hides minors from signed-out users and matches them by name only (`search.service.ts`). **Their photo still appears to signed-in viewers** in results (`avatarUrl`). Your 22 Nov decision said "under-18 name-only" | **Decision / Verify** |
| B25 | Abuse reporting, takedown, legal hold, hash blocking | none in code or schema; `media-layout.ts` has an `evidence/` area unused by any workflow | **Missing** |
| B26 | Backups | [server] `/srv/i2hub/backups/` and `/final/`, 20 Nov, plaintext, on `/dev/sda1`; no timer; no `age`, `rclone` or `restic` installed | **Missing** (beyond the two manual sets) |
| B27 | Monitoring | [code] `infra/server/i2hub-alert`: disk 70/85% (incl. `/srv/media`), containers, clamd/freshclam services, signature age ≥3 days, site, memory | Partial: no queue, quarantine or backup alerts |
| B28 | Messaging attachments | [code] migration `20261124100000_messaging` has no attachment columns | Not in scope (Doc 1) |

Staging volume today **[server]**:
- `/srv/media/i2hub` holds 37 MB in 24 files;
- `post_attachments`: 7 clean, 8 failed;
- `media_assets`: 3 ready;
- `user_resumes`: 8 clean;
- `org_logos`: none.

---

## C. Critical risks

| ID | Risk | Consequence |
|---|---|---|
| C1 | Only copy of every database and file on one VM disk; backups unencrypted and on that same disk | A disk, VM or account loss loses everything. A server compromise exposes the backups too |
| C2 | Infected originals and evidence lost (deleted, RAM-only, or 30 days) | A detection can't be reviewed, released or reported, and the false-positive question can't be answered; an approved retention rule is violated |
| C3 | No abuse reporting or takedown | Intermediary duties (IT Rules 2021) can't be met. Exact timelines: counsel |

The branch items (scanner lock-down, CPU cap, download audit) are **High**. They're coded already, so they come first because they're cheap.

---

## D. Target architecture

### D1. Media lifecycle (staging, single VM)

```mermaid
flowchart LR
  U[Upload via APISIX 50 MB] --> V[core: auth, size, magic bytes, ZIP/PDF bounds]
  V --> Q[(ingest tmpfs 1 GB: pending)]
  Q --> S{async: ClamAV INSTREAM over socket}
  S -->|clean| P[processor: decode, strip EXIF, WebP / text extract]
  P --> C[(media disk: clean / private / public display)]
  S -->|infected| IQ[(media disk: system/infected, 0700, 60 days)]
  S -->|unavailable| R[retry with back-off; stalled after 3 days; never published]
  IQ --> AR[admin review: release after rescan, or purge, audited]
  C --> D1[public display: Caddy + signed link]
  C --> D2[private: API, auth, audit row, no-store]
```

**Changes from today:**
- The infected area moves **off the RAM disk** to a persistent `0700` folder on the media disk. Caddy never mounts it. The media disk is `noexec,nosuid,nodev`.
- Infected originals of **every** category are kept 60 days, with their evidence.
- Statuses stay as they are: `pending`, `clean`, `infected`, `failed`, `stalled`. The scanner verdict `unavailable` maps to retry, then `stalled`; it is **never** `infected`. **No new statuses.**

### D2. Backup and recovery

```mermaid
flowchart LR
  T[systemd timer: i2hub-backup] --> L[Redis lease media:maintenance:backup_active]
  L --> PG[pg_dump -Fc] --> E1[age encrypt]
  L --> MG[mongodump --archive --gzip] --> E2[age encrypt]
  L --> MD[tar media + system/infected] --> E3[age encrypt]
  E1 & E2 & E3 --> M[manifest.json + SHA-256 of plaintext and ciphertext]
  M --> F[finalise: rename .partial to final]
  F --> X[upload to off-server bucket, write-once]
  X --> A[i2hub-alert: backup age, failures]
  X --> RD[monthly restore drill off Hostinger with the private key]
```

---

## E. Implementation roadmap

| Phase | Scope | Depends on | Acceptance |
|---|---|---|---|
| **0** | This assessment; pause the uncommitted Phase 1 work in the scratch worktree | none | You approve this document |
| **0.5** | Merge and deploy `fix/media-first-step`: socket-only clamd, 4 threads, processor `cpus: 1.0`, download audit. Server order: `setup-clamav.sh` right before the deploy | CI green (rerun the flaky test) | Nothing on 3310; scans clean through the socket; audit rows written |
| **1** | Durable infected quarantine and evidence (§8–§10); 60-day purge for `infected` only | additive migration (§G) | Tests in §H Quarantine pass; restart keeps quarantined files |
| **2** | Resource bounds: PDF page cap; tmpfs back-pressure (refuse new uploads at 80% with "busy, try again"); confirm OOXML limits | product limits ([decision]) | Bomb, page and back-pressure tests pass |
| **3** | Media-host rate limit by routing the media host through APISIX (`limit-req` per IP); logo-system decision and plan | APISIX config | Rate-limit test; no change to signed links |
| **4** | Abuse handling **inside the admin panel's Reports module** (needs that plan approved first): report endpoint, queue, hide, takedown (file + public sizes), legal hold, `blocked_media_hashes`, appeal | admin-panel approval; counsel answers | §H Abuse tests |
| **5** | Backup boundary, dumps, archive, manifest, atomic finalisation | Redis lease in the workers (§14) | Backup verified locally; boundary test |
| **6** | `age` encryption, off-server upload, alerts | provider and retention decisions; install `age` and an uploader on the server | Off-server object exists, ciphertext SHA-256 matches, alert on failure |
| **7** | Full restore drill off Hostinger | Phase 6 | §16 checklist all green; drill recorded |
| **8** | Production readiness: object storage and signed uploads (`production-setup.md`), runbooks, capacity | provider decision | Separate plan |

---

## F. File-level implementation map (proposed; nothing written)

| Area | File (actual) | Today | Change |
|---|---|---|---|
| Scanner evidence | `backend/libs/storage/clamd-scanner.ts` (`ClamdMalwareScanner.scan`) | Returns the verdict; logs the signature only | Return `{verdict, detectionName}` and add `version()` (clamd `zVERSION`), cached about 10 min. Keep `scan()` for callers |
| Scanner interface | `backend/libs/storage/malware-scanner.ts` | `ScanVerdict` | Optional `ScanDetails` type; simulated scanners return no details |
| Storage areas | `backend/libs/storage/storage.module.ts` (`POST_DOCUMENT_AREA_DIRS`, `LOGO_FILE_AREA_DIRS`) | `infected: 'system/ingest/infected'` (tmpfs) | `infected: 'system/infected/<category>'` on the media disk |
| Durable move | `backend/libs/storage/local-object-storage.ts` (`move`, `put`) | `rename` across areas (fails across filesystems) | `moveDurable()`: copy to `.partial`, `fsync`, check SHA-256, `rename`, `fsync` the folder, then remove the source. Rename alone can't cross from tmpfs to disk |
| Attachments | `post-service/post/attachments/attachment-scan.service.ts` (lines ~121–125, `purgeExpired`) | Move to tmpfs infected; purge infected/failed/stalled at 30 days | Durable move + evidence. Purge `infected` at **60** days and `failed`/`stalled` at 30 (unchanged). Skip while the backup lease or a legal hold is set |
| Resumes | `profile-service/profile/resume/resume-scan.service.ts` (lines 95–98, `purgeExpired`) | **Deletes the file** on detection | Durable move + evidence; same purge rule |
| Logos | `organization-service/logo/logo-scan.service.ts` | Like attachments | Same |
| Images | `media-service/media-store/media-assets.service.ts` (`finishRejected`, line ~470) | Removes the quarantine copy on every rejection, **including infected** | For `infected` only: preserve via the durable move. Other rejects (bad type, too big) unchanged |
| Shared queue | `backend/libs/storage/scan-queue.ts` | `SCANNED_RETENTION_DAYS = 30` | Add `INFECTED_RETENTION_DAYS = 60` |
| Reconciler | new: `backend/libs/storage/infected-reconciler.ts`, run by the existing async workers | none | Hourly: a file in `system/infected` with no `infected` row older than 24 h is deleted; an `infected` row whose file is missing raises an alert |
| Backup lease | `media-worker.service.ts` (`purge`, `sweepQuarantine`), `attachment-cleanup.service.ts`, the 3 scan services' `purgeExpired`, `account-deletion.service.ts` (file removal after commit) | none | Before deleting or moving an existing file: `GET media:maintenance:backup_active`. If set, skip this cycle; account deletion leaves the file for the orphan sweep |
| Download audit | branch `7edf5211` | done | Merge |
| Compose | `infra/compose/docker-compose.hostinger.yml` | branch changes | none beyond the branch |
| Backup | new: `infra/server/i2hub-backup`, `i2hub-backup.service`, `.timer` (pattern of `i2hub-alert`) | none | §13–§15 |
| Alerts | `infra/server/i2hub-alert` | disk, services, signature age | Backup age > 26 h, last backup failed, `stalled` count > 0, infected rows past 60 days not purged, tmpfs > 80% |
| Restore | new: `infra/server/i2hub-restore-drill` (runs **off** Hostinger) | none | §16 |
| Docs | `docs/runbooks/` | rollback only | `backup-restore.md` |

---

## G. Database impact (additive, nullable; no migration written by this assessment)

| Table | New columns | Why |
|---|---|---|
| `post_attachments`, `user_resumes`, `org_logos` | `sha256 CHAR(64)`, `sha256_status VARCHAR(24)` (`computed` / `unavailable_historical`), `scan_engine VARCHAR(80)` (e.g. `ClamAV 1.5.4/28194`), `detection_name VARCHAR(128)`, `quarantined_at TIMESTAMPTZ` | Evidence, integrity, rescans, 60-day purge |
| `media_assets` | `source_sha256 CHAR(64)`, `source_sha256_status VARCHAR(24)`, `master_sha256 CHAR(64)`, `scan_engine`, `detection_name`, `quarantined_at` | The raw upload is deleted after processing, so its hash must be taken at upload. **Historical rows get `unavailable_historical`, never a hash of the WebP** |
| new: `blocked_media_hashes` (Phase 4) | `sha256 CHAR(64) PK`, `reason`, `case_ref`, `created_by`, `created_at` | Stops re-uploads of removed files. One small table; no replacement of existing ones |

**Indexes:**
- partial index on `(quarantined_at) WHERE scan_status = 'infected'` on each scan table, for the purge;
- `sha256` lookup through the PK of `blocked_media_hashes` only. No index on the media tables until hash blocking needs it.

**Per-variant checksums: none.** Display sizes are regenerated from the master, so `master_sha256` is enough.

**Compatibility:**
- Existing rows stay valid: nullable columns, no defaults that rewrite the table.
- API responses don't change.
- Frontend impact: none until the admin review screens exist.

---

## H. Testing and recovery strategy

All of these run in CI or in throwaway containers. **Nothing runs on staging without approval.**

| Group | Tests |
|---|---|
| Upload | Valid file per category; wrong extension; declared vs actual type mismatch; magic-byte mismatch; oversize (multer 413); empty; corrupt image; 50,000 × 50,000 PNG header (pixel limit); malformed PDF; 10,000-page PDF (after the cap); DOCX expansion bomb; nested ZIP bomb; SVG with `<script>` (refused); `../` in the file name (display name only, keys are UUIDs); duplicate upload |
| Scanner | Clean; EICAR; daemon down; timeout; garbage reply; empty reply; connection closed mid-stream; missing socket file (on the branch); the same row claimed by two workers (lease); `unavailable` never becomes `infected` or published |
| Quarantine | EICAR preserved with SHA-256, signature and engine version; DB failure after the file move (reconciler cleans up); disk full during copy (`.partial` removed, row stays pending); crash between steps (idempotent rescan); restart keeps the file; purge at 60 days, not 59; legal hold blocks the purge; admin release requires a clean rescan |
| Processor | CPU-heavy image (stays within 1 CPU); memory bomb (stopped at 1 GB, row retried, then rejected); `/tmp` 64 MB full; timeout; malformed input; no outbound network (`media-net` internal); no secrets in the environment |
| Delivery | Signed public size; expired signature; bad signature; unsigned link; direct path to a private file (404); unauthorised resume and attachment (404); `no-store` and nosniff; audit row per download; rate limit (after Phase 3) |
| Backup | Success path; `pg_dump` fails; `mongodump` fails; tar fails; lease expires mid-run; process killed (`.partial` left, never finalised); encryption fails; upload fails, then retried; checksum mismatch detected; restore drill (§16) |

---

## 8–10. Scanner and quarantine design (Phase 1 detail)

**Order of operations for an infected file.** The file is written first and the database committed second, so a row never points at a missing file:

1. The worker holds the lease (`SKIP LOCKED` + 300 s, existing).
2. Stream the quarantined original through SHA-256 and clamd at the same time. One read; the hash covers the exact bytes scanned.
3. Verdict `infected`:
   - a) copy the file to `system/infected/<category>/<key>.partial`, `fsync`;
   - b) re-hash it and compare with step 2;
   - c) `rename` to the final name and `fsync` the folder.
4. One guarded `UPDATE`:
   - sets `scan_status='infected'`, `sha256`, `scan_engine`, `detection_name`, `quarantined_at`, `scanned_at`;
   - the `WHERE` includes `scan_status='pending'` and the lease.
5. Remove the tmpfs original. A failure here is harmless: the existing `sweepQuarantine` removes it.
6. Audit row `*_infected`: existing action names, plus the hash and signature in `newValue`.

**Crash cases:**

| Crash point | State after | Recovery |
|---|---|---|
| After 3a/3b | `.partial` left | Reconciler deletes `.partial` files older than 1 h. The row is still `pending`, so it's rescanned |
| After 3c, before 4 | Final file exists; row `pending` | Rescan finds it infected again; the rename overwrites the same key. Reconciler: a file with no `infected` row after 24 h is deleted only if the row is gone or clean |
| After 4, before 5 | Duplicate copy on tmpfs | Swept by `sweepQuarantine` |

**Other rules:**
- **Scanner-unavailable files never enter `system/infected`.** They stay `pending`, then `stalled`, and keep their existing 30-day rule.
- **Release:** done by an admin, audited, and only when a rescan with current definitions says `clean`. A second admin approves (admin-panel plan B5). The release goes back through the normal pipeline, so images are re-encoded.
- **Access:** folder `0700 i2hub-media`; never mounted by Caddy or the processor; admins read it through the admin API only, as an audited download.

---

## 11. Storage and delivery

The media host stays on Caddy with `forward_auth`.

For the rate limit, send the media host through APISIX, as the web and API hosts already are (`WEB_UPSTREAM`/`API_UPSTREAM` pattern). Then add `limit-req` keyed on the client IP, at about 50 requests per second with a burst of 100. **[decision]**: the numbers are proposals.

No change to the signed-link design.

---

## 12. Abuse and privacy

- **Reports** depends on the admin panel plan being approved. **There is no existing module to extend.**
- Minimum for media:
  - a report action on posts, comments, profiles and pages;
  - a queue;
  - hide (instant), then takedown that removes the file and its public sizes;
  - legal hold (stops every purge for that object, copies it to `evidence/<case_id>/`);
  - `blocked_media_hashes` for re-uploads;
  - appeals;
  - an audit row for every step.
- **Legal points** (counsel, Doc 1 §7.5): IT Rules timelines, POCSO reporting, whether hash matching is expected, how long removed content must be kept.
- **Under-18 [decision]:** today a minor's photo appears to signed-in people in search results. Your 22 Nov decision said name-only. Proposal: drop `avatarUrl` for minors in search results and suggestions, and show the photo only on the profile itself under the normal profile rules.

---

## 13–14. Backup set and coordinated boundary

**What makes the boundary consistent:**
- uploads only **add** files under new random keys;
- deletions and moves are the only operations that can break "every database row has its file".

So the lease pauses only those, and uploads keep working.

**Sequence** (`infra/server/i2hub-backup`, root, systemd timer):

1. `SET media:maintenance:backup_active <backup_id> NX PX 1800000` (30-min lease) in the existing Redis. If it's already set, stop and alert.
2. `pg_dump -Fc` through `docker exec i2hub-postgres`: one consistent snapshot. Rows deleted after this point have files that still exist, because deletions are paused.
3. `mongodump --archive --gzip` (notifications; no media references).
4. `tar` of `/srv/media/i2hub`, **including `system/infected`**, excluding `system/ingest` (tmpfs, unscanned). Files added after step 2 become harmless orphans; the orphan sweep removes them after a restore.
5. `DEL` the key, only if its value is still this backup's id (a small Lua compare-and-delete).
6. **The lease expiring is the crash safety:** a killed backup can never lock the platform for more than 30 min.

**Who must honour the lease:** the jobs listed in §F (all in `async`, apart from account deletion's file removal in `core`). The admin service runs inside `core` and has no media-deleting route today.

**Each component is streamed:** `dump | tee >(sha256sum) | age -R recipients > part.age.partial`. **No plaintext ever touches the disk.**

**Manifest**, encrypted too, with a copy of the non-personal fields in plain text:
- backup id, start and end times, the deployed image tag;
- row counts of the key tables;
- media file count;
- plaintext and ciphertext SHA-256 and size of each part;
- the Postgres and Mongo versions.

**Finalisation:** rename `.partial` to final only after every part and the manifest are done. On any failure, delete the partials and alert.

**Existing sets:** `/srv/i2hub/backups/` and `/srv/i2hub/backups/final/` are left untouched. New sets go to `/srv/i2hub/backups/sets/<id>/` locally, keeping the last 2, then off-server.

---

## 15. Encryption and off-server destination

- **`age`**, public key only, at `/etc/i2hub/backup-recipient.txt`. The private identity stays offline with you, never on Hostinger.
- **Needs approval:** installing `age` on the server (for encryption only) and an uploader.

**Destination options.** Doc 1 D4 says data stays in India, with backups in Delhi:

| Option | India region | Write-once / retention lock | Cost at today's size (about 35 MB per set) | Notes |
|---|---|---|---|---|
| **Google Cloud Storage, Delhi (`asia-south2`)** | Yes | Bucket retention policy plus object versioning | Free while the credits last (to Jan 2027), then a few rupees a month | Matches Doc 1 D4 and the production direction (Doc 2 §4). Upload-only service account. **Recommended** |
| Cloudflare R2 | No India-specific region | Bucket lock rules | Free up to 10 GB | Conflicts with D4 unless counsel/you relax it |
| Backblaze B2 | No India region | Object lock | Very low | Same conflict |
| Hostinger's own backups | Same provider, likely same region | Unknown | Paid add-on | Not independent of the failure domain |

**Uploader:** `rclone` (MIT) to GCS with an object-create-only credential, so a server compromise can't delete old backups.

---

## 16. Restore drill (monthly; on your laptop or a throwaway VM, **never Hostinger**)

1. Download a set and check the ciphertext SHA-256 against the manifest. Decrypt with the offline key.
2. **Postgres 16:**
   - `pg_restore` into an empty container, exit code 0;
   - row counts equal the manifest;
   - indexes, constraints, sequences, extensions and functions present (compare `pg_dump --schema-only` before and after).
3. **Mongo 7:** restore; collection and document counts equal the manifest; indexes, including TTL, present.
4. **Media:**
   - extract;
   - file count and per-file SHA-256 list equal the manifest;
   - `system/infected` present.
5. **Cross-check:**
   - every clean `storage_ref` and every `ready` media asset resolves to a file;
   - orphan files listed (expected and harmless);
   - private files aren't under the public folders.
6. Record the date, set id, duration and result in `docs/runbooks/backup-restore.md`.

**"Full recovery proven" is claimed only after step 6 succeeds once.**

---

## 17. Monitoring additions (inside `i2hub-alert`, no new stack)

| Metric | Threshold |
|---|---|
| Backup age | warning > 26 h, critical > 50 h |
| Last backup run | critical if it failed |
| `stalled` rows (any scan table) | warning > 0 |
| `pending` rows older than 1 h | warning |
| Infected rows past 60 days still present | warning (purge broken) |
| tmpfs `ingest` | warning ≥ 80% |
| Restore drill | warning if none in 35 days |

---

## I. Open decisions (only yours or counsel's)

1. **RPO:** keep Doc 1's 1 h (needs Postgres WAL archiving, more work) or accept 24 h for staging and keep 1 h as a production target.
2. **Off-server provider:** recommended GCS Delhi, matching D4.
3. **Off-server retention:** proposed 7 daily, 4 weekly, 3 monthly.
4. **Installing `age` and `rclone` on Hostinger.**
5. **PDF page cap:** proposed 300 for documents, 10 for resumes.
6. **Media-host rate limit numbers.**
7. **HEIC:** keep refusing (proposed) after an iPhone test.
8. **Under-18 photos in search** (§12).
9. **Logo system:** which one is authoritative, and when to retire the other.
10. **Approve the admin panel plan**, which holds the Reports module.
11. **Counsel questions** (Doc 1 §7.5).
12. **What happens to the uncommitted Phase 1 code** in the scratch worktree.

---

## J. Approval request

**Can start on your approval (no outside blockers):**
- Phase 0.5: merge and deploy the branch, with the server step;
- Phase 1: durable quarantine and evidence, plus the additive migration;
- Phase 2: resource bounds, once you pick the PDF cap;
- Phase 3: rate limit, once you pick the numbers;
- Phase 5: backup boundary and local verified sets. Needs no provider, but sets stay on the server until Phase 6.

**Blocked until decided:**
- Phase 6: provider, retention, installing the tools;
- Phase 7: needs Phase 6;
- Phase 4: admin-panel approval and counsel;
- Phase 8: production provider.

**Operations that each need an explicit yes when the time comes:**
- running `setup-clamav.sh` on the server;
- each deploy;
- installing `age` and `rclone`;
- creating the bucket and its credential;
- enabling the backup timer;
- the first off-server upload;
- any test that writes to staging;
- deleting anything under `/srv/i2hub/backups`. **Never proposed.**
