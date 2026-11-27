# components

The post card and its parts, post detail, attachments, drafts, apply buttons.

## What is inside

| Name | What it is |
|---|---|
| `create/` | Writing a post: type fields, uploads, file access. |
| `AnnouncementBanner.tsx` | The institution announcement slider at the top of the home feed: one slide per unread announcement, closed or opened marks it read. |
| `ApplyButton.tsx` | Component: apply button. |
| `AttachmentList.tsx` | Component: attachment list. |
| `CodeDocumentHub.tsx` | Component: code document hub. |
| `DocumentAccessButton.tsx` | Component: document access button. |
| `DraftList.tsx` | Component: draft list. |
| `OpeningApplyButton.tsx` | Component: opening apply button. |
| `PostAuthorsDrawer.tsx` | The author's "Show to other users" switches (Settings → Profile section visibility). |
| `PostButton.tsx` | Component: post button. |
| `PostCard.tsx` | Component: post card. |
| `PostCardTabs.tsx` | Component: post card tabs. |
| `PostDetailPanel.tsx` | Component: post detail panel. |
| `PostImages.tsx` | Component: post images. |
| `PostMedia.tsx` | Component: post media. |
| `PostOptionsMenu.tsx` | Component: post options menu. |

Tests: 12 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


## Attachment upload states

Neutral upload states (no virus/scan wording). Shared UI: `shared/ui/UploadScanStatus.tsx`.

- `pending` / `stalled`: spinner + "Uploading…" for uploader; spinner + "Loading…" for readers (no link until ready).
- `clean`: file shown normally (or "Uploaded" in uploader).
- `infected`: "Couldn't upload this file. Try another one."
- `failed`: "Upload failed. Try again."

The author can still open their own pending/stalled file. Feed routes stay clean-only.

_Keep this file current when you add, move or remove files here._

Audit fix (2026-11-27): secondary text uses the `muted` token, small copy uses `text-xs`, brand indigo uses `primary`, and offscreen avatars lazy-load.

`PostImages` uses 480/960 display variants with `srcSet` and keeps the original file for the full-size viewer.
