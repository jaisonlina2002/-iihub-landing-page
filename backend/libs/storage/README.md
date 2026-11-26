# storage

Saving and reading uploaded files (local disk in development, object storage in production) and the virus scan.

## What is inside

| Name | What it is |
|---|---|
| `clamd-scanner.ts` | `ClamdMalwareScanner`: `scan()` |
| `local-object-storage.ts` | `LocalObjectStorage`: `ensureLayout()`, `put()`, `move()`, `exists()`, `read()`, `remove()`... |
| `malware-scanner.ts` | `UnavailableMalwareScanner`: `scan()` |
| `object-storage.ts` | `InvalidStorageKeyError`: `put()`, `move()`, `exists()`, `read()`, `remove()`, `list()`... |
| `quarantine.ts` | Infected-file evidence and retention for every scanned upload: `INFECTED_RETENTION_DAYS` (60), `infectedColumns()` (SHA-256, detection, scanner version, hold date), `sha256OfStream()`, and the backup pause `backupActive()` (`media:maintenance:backup_active`). |
| `scan-queue.ts` | Shared rules for resume/logo scans: `claimDueScans()` (SKIP LOCKED + lease), `retryDelayMs()`, three days of retries then `stalled` (never `failed` for an outage); failed and stalled kept 30 days, infected 60 (`quarantine.ts`). |
| `storage.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |

Tests: 4 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


## Shared scan queue (2026-11-25)

`scan-queue.ts` no longer fails a resume or logo after a fixed number of tries.
An unavailable scanner retries with capped backoff for three days; after that
the row is `stalled`, not `failed`, and the file is kept. A later scan can still
make it clean. Stalled rows are claimed again and purged on the 30-day rule.

## Moves between filesystems (2026-11-26)

`LocalObjectStorage.move()` renames when both areas share a filesystem. When
they do not (EXDEV), it copies under a temporary name, flushes it to disk,
checks the size, renames it into place and only then removes the source.

_Keep this file current when you add, move or remove files here._
