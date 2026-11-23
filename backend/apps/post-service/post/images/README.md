# images

A post's pictures: up to 5 per post, in order, each with a caption and alt text.
Pictures go through the media pipeline (virus scan, re-encode in the processor,
location data removed), unlike an image attached as a file.

## What is inside

| Name | What it is |
|---|---|
| `post-images.controller.ts` | `GET` and `PUT /api/posts/:postId/images`: read and save the post's pictures. |
| `post-images.service.ts` | Checks the author, the limits and that each picture is the author's own scanned image; builds the public display links. |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
