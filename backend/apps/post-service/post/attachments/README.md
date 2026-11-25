# attachments

Files attached to a post: upload, scan, who may download, and clean-up of removed files.

## What is inside

| Name | What it is |
|---|---|
| `attachment-cleanup.service.ts` | Removes abandoned uploads and stored files no row references (quarantine, clean and infected areas). `AttachmentCleanupService`: `onApplicationBootstrap()`, `onModuleDestroy()`, `sweep()`, `orphanPassBlocker()` |
| `attachment-policy.ts` | Exports `ATTACHMENT_UPLOAD`, `AttachmentKind`, `ATTACHMENT_KINDS`, `ATTACHMENT_MESSAGES`, `IncomingFile`... |
| `attachment-scan.service.ts` | The malware scan, run in the async container, never inside the upload request: claims waiting rows (SKIP LOCKED, lease), scans, moves the file to clean or infected, writes `scan_status`; retries a scanner that is down with capped backoff for three days, then marks the row `stalled` (file kept); purges infected, failed and stalled rows and files 30 days after the scan. Audits infected and failed. |
| `attachment-scan.worker.ts` | Runs the scan every 2 seconds and the 30-day purge every 6 hours. Worker role only. |
| `post-access.service.ts` | Logic for post access. `PostAccessService`: `findManageablePost()`, `findDeletablePost()`, `canManage()`, `managedAccounts()` |
| `post-attachments.controller.ts` | HTTP endpoints under `/api/posts/:postId/attachments`. |
| `post-attachments.service.ts` | Logic for post attachments. `PostAttachmentsService`: `upload()`, `list()`, `download()`, `listForFeed()`, `attachmentsFor()`, `downloadForFeed()`... |
| `upload-cleanup.ts` | `TempUploadCleanupInterceptor`: `intercept()`, `catch()` |
| `upload-rate-limit.guard.ts` | Checks each request before it reaches the handler. |

Tests: 5 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


## Scanner outages (2026-11-25)

An unreachable ClamAV is never a failed scan. The row stays `pending` with
capped 15-minute backoff for three days, then becomes `stalled`; the file stays
in quarantine. `last_scan_error` and `last_scan_error_at` record the reason and
are never returned by an API. Only a missing/unreadable file is `failed`. The
uploader may open their own pending or stalled file through the author route;
readers only see a placeholder. Stalled rows follow the 30-day purge.

_Keep this file current when you add, move or remove files here._
