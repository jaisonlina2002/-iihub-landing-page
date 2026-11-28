-- Index author full_name with iihub_simple tsvector so postsPostgres can split
-- post-content FTS and author-name FTS into indexable UNION branches instead of
-- forcing a cross-table Parallel Seq Scan on posts.
CREATE INDEX IF NOT EXISTS "users_search_simple_name_tsv_idx"
  ON "users" USING gin (to_tsvector('iihub_simple', coalesce("full_name", '')))
  WHERE ("deleted_at" IS NULL AND "account_state" = 'active');
