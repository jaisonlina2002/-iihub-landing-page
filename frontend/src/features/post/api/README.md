# api

Calls to post-service: posts, drafts, attachments, document access, NDAs, applications.

## What is inside

| Name | What it is |
|---|---|
| `applications.ts` | Applications between individuals and entity posts: what the detail page renders, the individual's own list, and the receiving org/institution's list. |
| `document-access.ts` | Exports `AttachmentAccess`, `AccessRequestStatus`, `AccessDecision`, `AccessRequest`, `AccessStatus`... |
| `drafts.ts` | Exports `ServerPost`, `DraftInput`, `DraftUpdateInput`, `PublishResult`, `DraftCallFailure`... |
| `nda.ts` | Exports `NdaStatus`, `NdaInboxItem`, `NdaInboxPage`, `signNda`, `fetchNdaInbox`... |
| `post-attachments.ts` | Exports `PostAttachment`, `isNetworkFailure`, `listPostAttachments`, `uploadPostAttachment`, `removePostAttachment` |
| `post-images.ts` | A post's pictures: read, save (order, captions, alt text); limits `POST_IMAGES_MAX`, `POST_IMAGE_CAPTION_MAX`. |
| `posts.ts` | Exports `fetchPostCatalog`, `fetchCreditCheck` |
| `posts.types.ts` | Contract types (docs/api/M2-5-PST-02-api-contract.md). |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
