# Post attachments - M2-5-PST-03

Upload, list, download and delete files attached to a post or draft, with
server-side validation, account-ownership checks and a malware-scan gate.
Development storage is the local disk; the code is written against a storage
interface so an S3-compatible adapter can replace it (see the last section).

Code: `backend/apps/post-service/post/attachments/` and
`backend/libs/storage/`.

## Storage

| Setting | Default | Notes |
|---|---|---|
| `POST_ATTACHMENTS_DIR` | `var/post-attachments` | Relative to `backend` unless absolute. Git- and docker-ignored. The API serves no static files, so nothing here is reachable except through the routes below. |

Layout under that directory:

| Folder | Holds | Served? |
|---|---|---|
| `incoming/` | multer's temporary request bodies, random names | never |
| `quarantine/` | every upload, until a malware scan clears it | never |
| `clean/` | files a scanner reported clean | yes - the only area downloads read |
| `infected/` | files a scanner flagged | never |

Every stored object is named by a server-generated UUID (`post_attachments.storage_ref`).
The user's file name is display metadata only and never becomes a path; the
storage layer refuses any key that is not a UUID, so `../` or absolute paths
cannot escape the directory.

No database change: the attachment record is PST-01's `post_attachments`, and
the scan state is the folder the file is in.

## Rules

From **TC_POST_007** (`IIHUB_Test_Cases_v4.xlsx`):

| Rule | Value |
|---|---|
| Types | PDF, DOCX, PPTX, XLSX, PNG, JPG/JPEG, ZIP |
| Max size | 50 MB per file |
| Refused | everything else, including `.exe`, `.sh`, `.bat`, `.doc`, double extensions such as `x.pdf.exe`, and names with no extension |

Every upload is checked on the server, independently of the browser:

1. **Name** - last path segment only, control characters removed, max 255 characters.
2. **Extension** - must be on the list above.
3. **Declared type** - the multipart `Content-Type` must belong to that extension
   (`application/x-zip-compressed` is accepted for ZIP, as Windows sends it).
4. **Content** - the first and last bytes must match: `%PDF-`, the PNG and JPEG
   signatures, a ZIP header, and for DOCX/PPTX/XLSX a ZIP that contains
   `[Content_Types].xml` and `word/`, `ppt/` or `xl/` respectively.
5. **Payload** - a picture (PNG, JPG, WEBP) carrying `<?php` or a `<script`
   tag is refused. Documents (PDF, DOCX, PPTX, XLSX, ZIP, CSV) are NOT refused
   for byte markers since 26 Nov 2026: Word, Chrome and LaTeX add
   `/OpenAction`, fillable resumes carry `/AcroForm`, `/JS` matches ordinary
   font names, and data exports ship `.js` files. They are refused only when
   the malware scan (ClamAV, after upload) finds malware; until then nobody
   but the uploader can open them, and an infected file is never served.
6. **Archive** - a ZIP is opened and READ (never unpacked) so its structure is
   judged: a file name that escapes its folder (`../`, an absolute path, a
   Windows drive letter) is refused, and an archive with too many entries or
   that expands far beyond its own size is refused. What the entries contain
   is left to ClamAV, which scans inside archives.

The stored and served `Content-Type` is the canonical one for the detected kind,
never the client's value.

Checks 1-6 are the upload guard (`src/media/upload-guard.ts`) and they run in
**every** environment. They are not a simulation: a renamed file, an embedded
payload, a PDF exploit or a hostile archive is refused the same way everywhere.

## The malware scan

The guard decides what a file **is**. The malware scanner decides whether it
may be **served**. They are separate on purpose.

`MALWARE_SCANNER` chooses the mode:

| Mode | Meaning |
|---|---|
| `quarantine-all` | No scanner can give a verdict, so every upload stays in `quarantine/` and is never served. Downloads answer **409**. |
| `simulated-clean` | **A simulation - no real scanning happens.** Every upload is treated as clean and moves to `clean/`. |

**In production the mode is forced to `quarantine-all`.** The simulation is
refused there with a loud error, whatever the settings say, so an unscanned file
can never be served in production - not by accident, and not by a copied
environment file.

Outside production the simulation is the default, so the feature is usable
while there is no antivirus; `MALWARE_SCANNER=quarantine-all` holds every file
there instead, which is how the quarantine path gets exercised.

AEMS 10.1 specifies ClamAV (run by AWS Lambda on the S3 ingest bucket), which
does not exist in this repository yet. Until a real scanner is bound to
`MALWARE_SCANNER`, production serves no attachments at all - which is the
correct behaviour for a platform that has not yet met its own scanning
requirement.

## The profile resume

A resume is a file the person can download again, so it is held to the same
rule. `user_resumes` carries a `scan_status` column - `clean`, `pending` or
`infected` - which is the scan state for that row, the way the storage area is
for an attachment:

- a file the guard accepted is scanned on upload; an infected one is not stored;
- a file no scanner has cleared is stored (so the person keeps their upload and
  the fields parsed from it still reach them) but **is never downloaded** - the
  download answers **409**;
- the upload guard runs on a resume too, so a renamed file, a PDF carrying
  JavaScript, or a `.docx` that is really a ZIP of something else is refused.

The web says so rather than leaving a dead link: while a resume is waiting, its
name is shown as text with "waiting for a security scan" beside it, and the
download link is not offered at all. The profile fields parsed from the resume
- the education, the experience, the skills - reach the person either way, and
so does the PDF the web builds from those fields; only the original uploaded
file waits.

## API

All routes need a signed-in user (Bearer token or the access-token cookie) and
an account that owns the post. Errors use the standard Nest body
`{ "statusCode", "message", "error" }`.

### Upload - `POST /api/posts/:postId/attachments`

`multipart/form-data` with **exactly one part**: the file, in field `file`. Any
other field is rejected.

`201`:

```json
{
  "attachment": {
    "id": "3f6c…",
    "postId": "a1b2…",
    "fileName": "blueprint.pdf",
    "contentType": "application/pdf",
    "sizeBytes": 10485760,
    "uploadedAt": "2026-10-26T10:15:00.000Z",
    "scanStatus": "pending"
  }
}
```

`id` is the stable reference for the frontend. No storage key, path or URL is
ever returned.

| Status | When | `message` |
|---|---|---|
| 400 | no file | `Choose a file to upload.` |
| 400 | empty file | `That file is empty.` |
| 400 | bad name | `That file name is not valid. Rename the file and try again.` |
| 400 | type not allowed / wrong declared type | `Upload a PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), PNG, JPG or ZIP file.` |
| 400 | content does not match the type | `The file does not match its type. Save it again in a supported format and re-upload.` |
| 400 | the file carries executable instructions | `This file contains content this service will not accept.` |
| 400 | the archive carries a file it will not accept | `This archive contains files this service will not accept.` |
| 400 | malformed post id, or an extra form field | Nest validation message |
| 401 | not signed in | `Session Expired - Please Login Again` |
| 404 | post missing, deleted, or not the caller's | `Post not found.` |
| 413 | over 50 MB | `Files can be up to 50 MB.` |
| 422 | the malware scan flagged the file | `This file failed the security scan and was not attached.` |
| 500 | the record could not be saved (the stored file is removed again) | `The attachment could not be saved. Please try again.` |
| 503 | storage unavailable | `File storage is unavailable. Please try again.` |

### List - `GET /api/posts/:postId/attachments`

`200` `{ "attachments": [ <attachment>, … ] }`, oldest first. `scanStatus` is
`pending`, `clean`, or `missing` (record exists but its file does not - logged
as an error; never served).

### Download - `GET /api/posts/:postId/attachments/:attachmentId/file`

`200` with the file, `Content-Disposition: attachment; filename*=UTF-8''…`,
`X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`.

| Status | When | `message` |
|---|---|---|
| 404 | attachment not on this post (including ids from other posts) | `Attachment not found.` |
| 404 | file missing from storage | `The file for this attachment is no longer available.` |
| 409 | still waiting for a malware scan | `This file is waiting for a security scan and cannot be opened yet.` |

plus 401 / 404 `Post not found.` as above.

### Delete - `DELETE /api/posts/:postId/attachments/:attachmentId`

`204`. Removes the record, then the file unless another record references it.

## Authorization

Deny by default. A post belongs to an account (PST-01), resolved from the
session on the server - never from the request:

| Post `account_type` | Who may upload, list, download, delete |
|---|---|
| `individual` | the user whose account it is |
| `organization` | a user whose own account is an **active** `organization` account and who is an **active admin of that organisation**, which is not deleted |
| `institution` | the same, for institutions |

The organisation/institution rule matches `RbacGuard` (M2-4-02): account type
must match and the account must be `active` (TC_AUTH_004 - no organisation
actions while pending approval). Membership is checked for the post's own
organisation, so a user who administers several organisations can manage each
of them. A deleted user gets nothing, even on their own post.

Invited or removed members, pending or suspended accounts, admins of a deleted
or different organisation, and other users all get the same
`404 Post not found.` as a missing post, so post ids cannot be probed. An
attachment id only resolves within the post it belongs to.

Nobody else - including viewers of a published post - can download an
attachment yet. Public and NDA-gated access are not implemented (see open
decisions).

## Malware scanning - outstanding dependency

AEMS 10.1 requires every file to be scanned (ClamAV, run by AWS Lambda on the
S3 ingest bucket) before it can be used. That pipeline does not exist yet, so:

- The scanner is an interface (`MALWARE_SCANNER`).
- **What is bound today is `SimulatedCleanMalwareScanner`: every upload is
  reported clean.** It is the agreed local-testing simulation, so an attachment
  moves from `quarantine/` to `clean/` straight away and shows in the feed for
  every user. It performs no scanning at all - it is not a security control.
- `UnavailableMalwareScanner` is the conservative alternative and is not bound:
  every upload then stays in `quarantine/` with `scanStatus: "pending"` and
  cannot be downloaded - not even by its owner. Owner-only access is not
  treated as a substitute for scanning.
- A scanner error is treated the same way: the file stays pending, never clean.
- When a real scanner is bound, `clean` moves the file to `clean/`, `infected`
  moves it to `infected/` and the upload is refused with 422.
- Files uploaded while no scanner was available need a re-scan job once one
  exists; that job is not part of PST-03.

## Cleanup and consistency

Storage and database writes are **not** one transaction:

| Failure | Handling |
|---|---|
| storage write fails | 503, no record; a half-written file is never visible (written under a temporary name, then renamed) |
| record insert fails after the file was stored | the file is deleted again, 500 |
| process dies between the two | the unreferenced file is removed by the sweep below |
| interrupted or oversized upload | multer removes the partial body; the temporary file of every request is deleted before the response is sent |

`AttachmentCleanupService` sweeps on start-up and then hourly (no scheduler
dependency):

- temporary uploads in `incoming/` older than 1 hour;
- objects in `quarantine/` and `clean/` older than 24 hours that **no**
  `post_attachments` row references. A file referenced by any record is never
  deleted.
- `infected/` is kept; how long to retain it is an open security decision.

Retrying an upload stores a new file and a new record (no idempotency key).

## Running the tests locally

The HTTP suite needs Postgres and Redis; the others need nothing.

```bash
cd backend
# unit suites only
npm test -- src/storage src/post/attachments/attachment-policy src/post/attachments/post-access src/post/attachments/attachment-cleanup

# everything, against throwaway containers
docker run -d --rm --name pst03-pg -e POSTGRES_USER=t -e POSTGRES_PASSWORD=t -e POSTGRES_DB=t -p 5441:5432 postgres:16-alpine
docker run -d --rm --name pst03-redis -p 6391:6379 redis:7-alpine
DATABASE_URL=postgresql://t:t@localhost:5441/t npm run migrate:deploy
TEST_DATABASE_URL=postgresql://t:t@localhost:5441/t REDIS_HOST=localhost REDIS_PORT=6391 JWT_SECRET=dev npm test -- src/storage src/post/attachments
```

The HTTP suite stores files in a temporary directory and deletes it afterwards.

## Moving to S3-compatible storage

The attachment service only uses `ObjectStorage` (`put`, `move`, `exists`,
`read`, `remove`, `list`). An S3 adapter implements it with one bucket or
prefix per area (`move` = copy + delete), is bound to `OBJECT_STORAGE` in
`StorageModule`, and needs no change to the routes or to `post_attachments`.
For large files AEMS 10.1 then expects presigned direct uploads to the ingest
bucket instead of streaming through the API, and CloudFront signed delivery;
those change the upload and download routes and need their own task.

## Known limits of these controls

- **The storage directory is a trust boundary.** Only a scanner verdict moves a
  file to `clean/` in code, but anything with write access to the directory
  could place a file there. Directories are created owner-only (`0700`, no
  effect on Windows) and symlinks are never treated as stored objects. With S3,
  write access to the trusted bucket should belong to the scanner role only.
- **Signature checks are a filter, not proof.** A crafted file can carry a
  valid signature with other content appended, and ZIP contents are not
  inspected (they are never extracted either). The malware scan is the real
  gate.
- **No upload rate limit.** Each request is capped at 50 MB on disk (streamed,
  never held in memory, refused before reading the body when not signed in),
  but there is no per-user limit on how many uploads are made.
- **An ambiguous database failure** (the insert committed but the connection
  dropped before the reply) deletes the file of a record that exists; the
  record then reports `scanStatus: "missing"`.
- Two simultaneous deletes of one attachment: one gets `204`, the other `404`.

## Open decisions (product / security)

1. **Maximum attachments per post** - not documented; no limit is enforced.
2. **Who may download from a published post**, and the **NDA/protected-file**
   policy (TC_POST_009, TC_POST_012) - only the owning account can download today.
3. **Malware scanning** - ClamAV pipeline (owner: infrastructure); until then
   all uploads stay pending.
4. **Retention of infected files.**
5. **Credit check on upload** - AEMS 10.1 says the upload intent checks the
   token balance; the Sprint 5 plan says drafts (and their uploads) are free.
   This implementation follows the sprint plan: no credit check, no ledger row.
6. **Route versioning** - AEMS uses `/api/v1/storage/...`; this follows the
   repository's existing unversioned `/api/...` routes.
7. **Upload before a post exists** - `post_attachments.post_id` is required, so
   files attach to an existing draft (created by PST-05).
