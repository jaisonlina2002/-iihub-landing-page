-- "My activity" on the signed-in person's own profile.
--
-- GET /api/me/activity lists the person's newest actions: posts they published,
-- and posts they liked, reshared or commented on. Each kind is read on its own,
-- newest first, with a small LIMIT, and the few rows are merged. For that to stay
-- an index range scan at 100k users, each source needs an index that starts with
-- the person and ends with the time the list is ordered by.
--
-- posts_account_status_idx and posts_author_id_idx do not serve it: neither has
-- published_at, so a prolific author would be read whole and sorted. The
-- existing post_likes_user_id_idx and the comment/reshare tables have no time
-- column in their indexes either.
--
-- The predicates are partial where the query filters, so drafts, deleted posts
-- and deleted comments are never indexed.
--
-- IF NOT EXISTS so the statements are safe to re-run by hand while validating.
CREATE INDEX IF NOT EXISTS "posts_author_published_idx"
  ON "posts" ("author_id", "published_at" DESC)
  WHERE "status" = 'published' AND "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "post_likes_user_created_idx"
  ON "post_likes" ("user_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "post_reshares_user_created_idx"
  ON "post_reshares" ("user_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "post_comments_author_created_idx"
  ON "post_comments" ("author_id", "created_at" DESC)
  WHERE "deleted_at" IS NULL;

-- A plain CREATE INDEX blocks writes while it builds. These tables are small
-- today. Against a large live table, run each statement as CREATE INDEX
-- CONCURRENTLY outside the migration instead.
