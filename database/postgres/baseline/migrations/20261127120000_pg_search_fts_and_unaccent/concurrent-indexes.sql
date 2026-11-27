-- Run outside a transaction on large live tables to build indexes without write locks.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "posts_search_tsv_gin_idx"
  ON "posts" USING gin ("search_tsv")
  WHERE ("status" = 'published' AND "deleted_at" IS NULL);

CREATE INDEX CONCURRENTLY IF NOT EXISTS "posts_search_unaccent_title_trgm_idx"
  ON "posts" USING gin (lower(f_unaccent("title")) gin_trgm_ops)
  WHERE ("status" = 'published' AND "deleted_at" IS NULL);

CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_search_unaccent_name_trgm_idx"
  ON "users" USING gin (lower(f_unaccent("full_name")) gin_trgm_ops)
  WHERE ("deleted_at" IS NULL AND "account_type" = 'individual');

CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_search_lower_username_trgm_idx"
  ON "users" USING gin (lower("username") gin_trgm_ops)
  WHERE ("deleted_at" IS NULL AND "account_type" = 'individual');

CREATE INDEX CONCURRENTLY IF NOT EXISTS "organizations_search_unaccent_name_trgm_idx"
  ON "organizations" USING gin (lower(f_unaccent("legal_name")) gin_trgm_ops)
  WHERE ("deleted_at" IS NULL);

CREATE INDEX CONCURRENTLY IF NOT EXISTS "institutions_search_unaccent_name_trgm_idx"
  ON "institutions" USING gin (lower(f_unaccent("name")) gin_trgm_ops)
  WHERE ("deleted_at" IS NULL);
