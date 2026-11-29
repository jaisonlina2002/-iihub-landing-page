# post

Writing and showing a post: the post card, drafts, attachments, documents, NDAs, applying. Matches backend post-service.

## What is inside

| Name | What it is |
|---|---|
| `api/` | Calls to post-service: posts, drafts, attachments, document access, NDAs, applications. |
| `autofill/` | Filling a post form from an uploaded document. |
| `components/` | The post card and its parts, post detail, attachments, drafts, apply buttons. |
| `api.ts` | Client for the posts service's drafts and publish routes (`/api/posts`, see docs/features/post-drafts-publish.md). |
| `drafts.ts` | Small helpers for post drafts. |
| `nda.ts` | The viewer's NDA record for a post, and the author's edited repository URLs, kept in this browser until the posts API can hold them. |
| `patent-readiness.ts` | The ten points of the Invention Disclosure Form, asked when an author sets IP protection to Patent pending. |
| `post-form.ts` | Exports `POST_TYPE_DISPLAY_ORDER`, `sortCatalogTypes`, `PostTypeConfig`, `POST_TYPE_CONFIG`, `configFor`... |
| `post-schema.ts` | Exports `FieldKind`, `ChoiceOption`, `FieldDef`, `PATENT_DETAIL_FIELDS`, `isPatented`... |
| `types.ts` | The 16 post types as the screens name them, and the codes the posts service stores (`POST_TYPE_CODES` in the backend). |
| `useDrafts.ts` | React hook: drafts. |
| `workspace.ts` | Which feed cards carry the project workspace tabs — 🔒 Team Live Chat, 📝 Research Blogs and 📁 Code & Document Hub. |

Tests: 7 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
