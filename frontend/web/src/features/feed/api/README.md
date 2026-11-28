# api

Calls to feed-service: the feed, likes, comments, reshares.

## What is inside

| Name | What it is |
|---|---|
| `engagement.ts` | Exports `PostStats`, `NO_STATS`, `PostComment`, `CommentPage`, `COMMENT_MAX`... |
| `feed.ts` | Exports `FEED_ROUTE`, `FEED_DOMAIN_IDS`, `FeedDomainId`, `FeedAccountType`, `FeedEducationEntry`... |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


## Attachment scan states (2026-11-25)

`FeedAttachment` now carries the server's `scanStatus` (`pending`, `clean`,
`infected`, `failed`, `stalled`) so the card can show a placeholder instead of
a link for unscanned files. `clean` remains the only state that is downloadable
by a reader.

_Keep this file current when you add, move or remove files here._

Post attachment display images use `attachmentImageUrl` / `attachmentSrcSet` for cached 480/960 WebP cards; `attachmentUrl` stays the original download.
