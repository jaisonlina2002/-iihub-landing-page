-- Rollback for 20261127120000_pg_search_fts_and_unaccent.
DROP INDEX IF EXISTS "institutions_search_unaccent_name_trgm_idx";
DROP INDEX IF EXISTS "organizations_search_unaccent_name_trgm_idx";
DROP INDEX IF EXISTS "users_search_lower_username_trgm_idx";
DROP INDEX IF EXISTS "users_search_unaccent_name_trgm_idx";
DROP INDEX IF EXISTS "posts_search_unaccent_title_trgm_idx";
DROP INDEX IF EXISTS "posts_search_tsv_gin_idx";

ALTER TABLE "posts" DROP COLUMN IF EXISTS "search_tsv";

DROP TEXT SEARCH CONFIGURATION IF EXISTS iihub_simple;
DROP TEXT SEARCH CONFIGURATION IF EXISTS iihub_english;
DROP FUNCTION IF EXISTS f_unaccent(text);
