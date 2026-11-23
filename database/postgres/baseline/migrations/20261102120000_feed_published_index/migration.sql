-- The unfiltered feed.
--
-- GET /api/feed with no ?domain= and no ?type= is the default screen: every
-- published post on the platform, newest first. Until now the only index over
-- published rows was posts_type_published_idx (post_type, published_at DESC),
-- which cannot serve that query because post_type is not in its WHERE clause.
-- So the default feed planned as a sequential scan of posts plus a full sort.
-- Fine at 15 rows, hopeless at 1M.
--
-- Column order and direction match feed.service.ts's ORDER BY exactly -
-- published_at DESC, id DESC - including the id tie-break, so the plan is an
-- index scan with no sort node at all. The predicate is partial, so the index
-- only holds rows the feed can actually return: drafts and deleted rows are
-- never indexed, which keeps it close to the size of the visible feed.
--
-- It also serves the keyset pagination that will replace OFFSET: a "next page"
-- request becomes published_at/id < (last row) and walks this index directly.
--
-- IF NOT EXISTS so the statement is safe to re-run by hand while validating.
CREATE INDEX IF NOT EXISTS "posts_feed_published_idx"
  ON "posts" ("published_at" DESC, "id" DESC)
  WHERE "status" = 'published' AND "deleted_at" IS NULL;

-- Note for anyone deploying this against a large, live table: a plain
-- CREATE INDEX takes a SHARE lock and blocks writes for the duration. On this
-- table today (tens of rows) that is instant. If it ever has to run against a
-- table with millions of rows during traffic, drop this file's statement and
-- run CREATE INDEX CONCURRENTLY outside the migration instead - it cannot run
-- inside a transaction, which is how Prisma executes a migration.
