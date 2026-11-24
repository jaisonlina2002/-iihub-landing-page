# storage

Saving and reading uploaded files (local disk in development, object storage in production) and the virus scan.

## What is inside

| Name | What it is |
|---|---|
| `clamd-scanner.ts` | `ClamdMalwareScanner`: `scan()` |
| `local-object-storage.ts` | `LocalObjectStorage`: `ensureLayout()`, `put()`, `move()`, `exists()`, `read()`, `remove()`... |
| `malware-scanner.ts` | `UnavailableMalwareScanner`: `scan()` |
| `object-storage.ts` | `InvalidStorageKeyError`: `put()`, `move()`, `exists()`, `read()`, `remove()`, `list()`... |
| `scan-queue.ts` | The shared rules of every background malware scan (resumes, logos): `claimDueScans()` (SKIP LOCKED + lease), `retryDelayMs()`, 12 tries then failed, infected and failed kept 30 days. |
| `storage.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |

Tests: 3 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
