# media

Checks every upload must pass before it is accepted: file type, size, zip contents, dangerous names.

## What is inside

| Name | What it is |
|---|---|
| `pdf-syntax.ts` | Strict byte-level reader of a PDF's objects (every revision, decoded object streams) for security checks: refuses duplicate keys, hidden objects, encryption, external streams, active content and unsafe links; proves an `/OpenAction` is only local page navigation. |
| `upload-guard.ts` | `UploadGuard`: `guard()`. A resume PDF's raw `/OpenAction` marker passes only when `pdf-syntax.ts` proves every occurrence is local navigation; every other marker, and every OpenAction in other upload kinds, is still refused. |
| `zip-inspection.ts` | Exports `ZIP_LIMITS`, `DANGEROUS_ZIP_EXTENSIONS`, `ByteSource`, `bufferSource`, `fileSource`... |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
