# attachments

Files attached to a post: upload, scan, who may download, and clean-up of removed files.

## What is inside

| Name | What it is |
|---|---|
| `attachment-cleanup.service.ts` | Logic for attachment cleanup. `AttachmentCleanupService`: `onApplicationBootstrap()`, `onModuleDestroy()`, `sweep()`, `orphanPassBlocker()` |
| `attachment-policy.ts` | Exports `ATTACHMENT_UPLOAD`, `AttachmentKind`, `ATTACHMENT_KINDS`, `ATTACHMENT_MESSAGES`, `IncomingFile`... |
| `post-access.service.ts` | Logic for post access. `PostAccessService`: `findManageablePost()`, `findDeletablePost()`, `canManage()`, `managedAccounts()` |
| `post-attachments.controller.ts` | HTTP endpoints under `/api/posts/:postId/attachments`. |
| `post-attachments.service.ts` | Logic for post attachments. `PostAttachmentsService`: `upload()`, `list()`, `download()`, `listForFeed()`, `attachmentsFor()`, `downloadForFeed()`... |
| `upload-cleanup.ts` | `TempUploadCleanupInterceptor`: `intercept()`, `catch()` |
| `upload-rate-limit.guard.ts` | Checks each request before it reaches the handler. |

Tests: 5 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
