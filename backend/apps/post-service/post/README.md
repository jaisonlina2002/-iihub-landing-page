# post

A post itself: drafts, publishing, pictures, attachments, document access requests and NDAs.

## What is inside

| Name | What it is |
|---|---|
| `attachments/` | Files attached to a post: upload, scan, who may download, and clean-up of removed files. |
| `document-access/` | Requests to see a post's protected documents, and the author's approve, reject and revoke. |
| `drafts/` | Writing a post: drafts, editing, publishing and deleting. |
| `images/` | A post's pictures: up to 5, ordered, with captions and alt text; uploaded through the media pipeline (scan, re-encode, location data removed). |
| `nda/` | Non-disclosure agreements a reader accepts before seeing protected documents. |
| `post-types.ts` | The 16 universal post types (Master Development Document 3.1.2) as the stable codes the database CHECK constraint allows. |
| `post.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |

## Facts

- **Routes:** `/api/posts`, `/api/posts/:postId/attachments`, `/api/posts/:postId/images`
- **PostgreSQL tables used** (Prisma model names): `alertMatchJob`, `creditLedger`, `documentAccessRequest`, `institutionMember`, `ndaAgreement`, `orgFanoutJob`, `orgMember`, `post`, `postAttachment`, `user`, `userConnection`
- **Background work:** `attachments/attachment-cleanup.service.ts` (runs on a timer inside the process)
- **Uses these modules:** `attachments`, `document-access`, `identity-service`, `nda`, `notification-service`, `relationship-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
