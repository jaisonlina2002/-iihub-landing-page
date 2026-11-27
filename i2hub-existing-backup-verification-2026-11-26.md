# I2HUB Existing Backup Verification & Recovery Assessment (2026-11-26)

## 1. Executive Summary
- **Media (`i2hub-media.tgz`)**: Both `/srv/i2hub/backups/i2hub-media.tgz` and `/srv/i2hub/backups/final/i2hub-media.tgz` are byte-identical (`SHA-256: 199ad10a05730e981c67508d6e38af029be9bb7b8380e79d49ffb6309ab32f87`) and passed `tar -tzf ... >/dev/null`.
- **MongoDB (`i2hub-mongo.gz`)**: Both archives passed gzip integrity, `mongorestore --dryRun`, and isolated `mongo:7` restore tests. `final/` preserves all 132 original notifications unchanged plus 1 additional notification (133 total) and all 5 indexes.
- **PostgreSQL (`i2hub.dump`)**: Both dumps (`original`: 394,347 bytes; `final`: 395,081 bytes; 336 TOC entries) restored cleanly with exit code `0` into isolated `postgres:16-alpine` databases (`verify_original` and `verify_final`).
- **Best verified recovery candidate**: **`/srv/i2hub/backups/final/`** (contains the latest PostgreSQL dump `2026-11-20 11:55:26 UTC`, the latest MongoDB dump with 133 notifications, and the identical media archive).
- **Critical limitation**: Both `/srv/i2hub/backups/` and `/srv/i2hub/backups/final/` reside on the same Hostinger `/dev/sda1` filesystem, are **unencrypted** (`0644` inside `0700` `root:root` directories), and have **no off-server copy**.

---

## 2. VM and Docker Environment Inspected
- **Host**: Hostinger KVM 4 (`189.72.159.167`), `15 GiB` RAM (`11 GiB` available), `6.0 GiB` swap.
- **Filesystems**: `/dev/sda1` (`193G`, `114G` free) hosts `/` and `/srv/i2hub/backups/`; `/dev/loop1` (`50G`, `50G` free) hosts `/srv/media`.
- **Live PostgreSQL (`i2hub-postgres`)**: `postgres:16-alpine`, `2 GiB` memory limit (`37.68 MiB` in use).

---

## 3. Exact Backup Files, Timestamps & SHA-256 Checksums
- Parent directories: `/srv/i2hub` (`0755 root:root`), `/srv/i2hub/backups` (`0700 root:root`), `/srv/i2hub/backups/final` (`0700 root:root`).
- Files (`-rw-r--r-- root:root`):
  - `/srv/i2hub/backups/i2hub.dump`: `394,347 B` (`2026-11-20 10:24:20 UTC`), `SHA-256: 84db444f19829c3c76164612b59af226b13da70143f7acf50de901ef345ee18e`
  - `/srv/i2hub/backups/i2hub-mongo.gz`: `13K` (`2026-11-20 10:24:21 UTC`), `SHA-256: cfde64a2b42dfe7062d4d15f26fefa0a06badc68db256a2eeb7c059c78d59833`
  - `/srv/i2hub/backups/i2hub-media.tgz`: `33M` (`2026-11-20 10:26:29 UTC`), `SHA-256: 199ad10a05730e981c67508d6e38af029be9bb7b8380e79d49ffb6309ab32f87`
  - `/srv/i2hub/backups/final/i2hub.dump`: `395,081 B` (`2026-11-20 11:55:26 UTC`), `SHA-256: d045607ab3e14ccb5e9b7570b8775e2b12c6e90750b6b96b5f02eb3cda7a4061`
  - `/srv/i2hub/backups/final/i2hub-mongo.gz`: `13K` (`2026-11-20 11:55:26 UTC`)
  - `/srv/i2hub/backups/final/i2hub-media.tgz`: `33M` (`2026-11-20 11:55:25 UTC`), `SHA-256: 199ad10a05730e981c67508d6e38af029be9bb7b8380e79d49ffb6309ab32f87`

---

## 4. PostgreSQL Restore & Comparison Results
- **Isolated instance**: `i2hub-pg-verify` (`postgres:16-alpine`, `--memory=1g --cpus=1`, `--internal` network `i2hub-pg-verify-net`, volume `i2hub-pg-verify-data`, no published ports, `/srv/i2hub/backups` mounted `:ro`).
- **Restore**: `pg_restore -U postgres -d verify_original --no-owner --no-acl /backups/i2hub.dump` (exit `0`) and `pg_restore -U postgres -d verify_final --no-owner --no-acl /backups/final/i2hub.dump` (exit `0`). Zero errors/warnings.
- **Unverified area**: Per-table row counts and deterministic content hashes were not collected due to a PowerShell quoting error on the comparison query before cleanup.

---

## 5. MongoDB Restore & Comparison Results
- Both archives restored cleanly into isolated `mongo:7` (`1 GiB`, `1 CPU`, no staging network):
  - Original: 1 migration, 132 notifications, 5 indexes, 0 failures.
  - Final: 1 migration, 133 notifications, 5 indexes, 0 failures; all 132 original notifications identical.

---

## 6. Media Archive Verification Results
- Both archives share `SHA-256: 199ad10a05730e981c67508d6e38af029be9bb7b8380e79d49ffb6309ab32f87` and passed `tar -tzf ... >/dev/null`.

---

## 7. Temporary Verification Resources Created and Removed
- **MongoDB**: `i2hub-backup-verify`, `i2hub-backup-verify-data`, `i2hub-backup-verify-net` — **removed and verified gone**.
- **PostgreSQL**: `i2hub-pg-verify`, `i2hub-pg-verify-data`, `i2hub-pg-verify-net` — **removed and verified gone**.

---

## 8. Security & Off-Server Backup Findings
- Backup directories are `0700 root:root` (protected from non-root users), but files are **unencrypted** and stored **only on `/dev/sda1`** (no off-server copy).

---

## 9. Recovery Readiness Assessment
- **PostgreSQL**: Archive integrity verified; isolated restore succeeded (exit `0`); per-table row counts/content equivalence not compared.
- **MongoDB**: Archive integrity, isolated restore, schema/indexes, data counts, and content equivalence **all verified**.
- **Media**: Archive integrity verified (`tar -tzf` + SHA-256).
- **Mutual consistency**: `final/` files were captured within ~1 second of each other (`2026-11-20 11:55:25–26 UTC`), but without a coordinated mutation freeze, strict atomic consistency is not guaranteed. Full application recovery is **not** verified end-to-end.

---

## 10. Prioritized Recommendations
1. **Critical**: Implement off-server encrypted backups (`age` public-key encryption) with automated restore drills.
2. **High**: Implement the coordinated backup boundary (`media:maintenance:backup_active`) before `pg_dump` + media archive.
3. **Medium**: Run per-table row-count and checksum parity checks on future PostgreSQL restore drills.
