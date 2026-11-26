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


## Attachment scan states (2026-11-25)

PostMedia and AttachmentList show `pending`/`stalled` files as "Checking
file…" with no link for readers. The uploader sees "Checking file… (only you
can open it)" with a link to the author route. A `failed` file is shown only to
its author as "File unavailable. Upload it again." Feed routes stay clean-only.

_Keep this file current when you add, move or remove files here._
