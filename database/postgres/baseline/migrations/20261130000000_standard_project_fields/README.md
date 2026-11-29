# Migration `20261130000000_standard_project_fields`

Moves the seven project post types onto the standard project fields and drops
the old IP rule from search.

## What it does

| Step | Effect |
| --- | --- |
| Backfill | Fills `ipProtection`, `accessPolicy` and `projectStage` in `posts.details` from the older per-type keys (`ip`, `patentStatus`, `projectStatus`, `publication`, `stage`, `productStage`), only where the standard key is missing. `accessPolicy` follows the old NDA rule exactly, so no post changes who can read it. The old keys stay in `details`, unused. |
| `search_tsv` | Rebuilt on `accessPolicy` alone, matching `isNdaGated()` in `backend/apps/feed-service/posts/post-visibility.ts`. |

## Locking

`DROP COLUMN` + `ADD COLUMN ... STORED` rewrites `posts` under an ACCESS EXCLUSIVE
lock (milliseconds on staging; plan a window on a large table). The backfill
`UPDATE` touches only project posts without all three keys.

## Files

| File | Purpose |
| --- | --- |
| `migration.sql` | Backfill, then the new `search_tsv` and its GIN index |
| `down.sql` | Restores the previous `search_tsv` rule; the added keys stay (harmless) |
