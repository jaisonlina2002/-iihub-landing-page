# document-access

Requests to see a post's protected documents, and the author's approve, reject and revoke.

## What is inside

| Name | What it is |
|---|---|
| `document-access.controller.ts` | HTTP endpoints. |
| `document-access.dto.ts` | Request body shape and its validation rules. |
| `document-access.policy.ts` | Document access control (Update 2). |
| `document-access.service.ts` | Logic for document access. `DocumentAccessService`: `status()`, `request()`, `issueToken()`, `download()`, `inbox()`, `decide()`... |
| `download-token.ts` | Exports `DownloadTokenClaims`, `documentTokenKey`, `signDownloadToken`, `verifyDownloadToken` |
| `pdf-watermark.ts` | Exports `PdfWatermarkError`, `WatermarkStamp`, `watermarkLabel`, `readAll`, `watermarkPdf` |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
