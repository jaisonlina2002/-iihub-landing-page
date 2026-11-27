-- Run outside a transaction on large live tables before or instead of migration.sql.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_search_simple_name_tsv_idx"
  ON "users" USING gin (to_tsvector('iihub_simple', coalesce("full_name", '')))
  WHERE ("deleted_at" IS NULL AND "account_state" = 'active');
