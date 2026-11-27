-- PostgreSQL-only search: accent folding (unaccent), English stemming (iihub_english),
-- simple unaccented config (iihub_simple), generated tsvector on posts (excluding
-- NDA-gated post bodies), and trigram GIN indexes on unaccented names.
--
-- Note for live production tables: CREATE INDEX without CONCURRENTLY takes a SHARE
-- lock. Run `concurrent-indexes.sql` outside a transaction on large live tables
-- before or instead of the index statements below.

CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- IMMUTABLE wrapper so unaccent() can be used in generated columns and GIN indexes.
CREATE OR REPLACE FUNCTION f_unaccent(text)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE PARALLEL SAFE STRICT
AS $$
  SELECT public.unaccent('public.unaccent', $1);
$$;

-- English + unaccent for post title/body full-text search.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_ts_config WHERE cfgname = 'iihub_english') THEN
    CREATE TEXT SEARCH CONFIGURATION iihub_english (COPY = pg_catalog.english);
    ALTER TEXT SEARCH CONFIGURATION iihub_english
      ALTER MAPPING FOR hword, hword_part, word
      WITH public.unaccent, english_stem;
  END IF;
END $$;

-- Simple + unaccent for person/author/org name matching without stemming.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_ts_config WHERE cfgname = 'iihub_simple') THEN
    CREATE TEXT SEARCH CONFIGURATION iihub_simple (COPY = pg_catalog.simple);
    ALTER TEXT SEARCH CONFIGURATION iihub_simple
      ALTER MAPPING FOR hword, hword_part, word
      WITH public.unaccent, simple;
  END IF;
END $$;

-- Generated stored tsvector on posts:
--   Weight A: title
--   Weight B: body, EXCLUDING NDA-gated posts (isNdaGated rules from post-visibility.ts)
--             so locked viewers can never match gated body text.
ALTER TABLE "posts"
  ADD COLUMN IF NOT EXISTS "search_tsv" tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('iihub_english', coalesce("title", '')), 'A') ||
    setweight(
      to_tsvector(
        'iihub_english',
        CASE
          WHEN "post_type" IN ('ug_stem_project', 'pg_project', 'thesis', 'research_paper', 'startup_idea', 'startup_venture', 'problem_statement')
           AND (
             lower(btrim(coalesce("details"->>'ip', ''))) IN ('ready for patent', 'patented')
             OR lower(btrim(coalesce("details"->>'patentStatus', ''))) IN ('ready_for_patent', 'patented')
           )
          THEN ''
          ELSE coalesce("body", '')
        END
      ),
      'B'
    )
  ) STORED;

CREATE INDEX IF NOT EXISTS "posts_search_tsv_gin_idx"
  ON "posts" USING gin ("search_tsv")
  WHERE ("status" = 'published' AND "deleted_at" IS NULL);

CREATE INDEX IF NOT EXISTS "posts_search_unaccent_title_trgm_idx"
  ON "posts" USING gin (lower(f_unaccent("title")) gin_trgm_ops)
  WHERE ("status" = 'published' AND "deleted_at" IS NULL);

CREATE INDEX IF NOT EXISTS "users_search_unaccent_name_trgm_idx"
  ON "users" USING gin (lower(f_unaccent("full_name")) gin_trgm_ops)
  WHERE ("deleted_at" IS NULL AND "account_type" = 'individual');

CREATE INDEX IF NOT EXISTS "users_search_lower_username_trgm_idx"
  ON "users" USING gin (lower("username") gin_trgm_ops)
  WHERE ("deleted_at" IS NULL AND "account_type" = 'individual');

CREATE INDEX IF NOT EXISTS "organizations_search_unaccent_name_trgm_idx"
  ON "organizations" USING gin (lower(f_unaccent("legal_name")) gin_trgm_ops)
  WHERE ("deleted_at" IS NULL);

CREATE INDEX IF NOT EXISTS "institutions_search_unaccent_name_trgm_idx"
  ON "institutions" USING gin (lower(f_unaccent("name")) gin_trgm_ops)
  WHERE ("deleted_at" IS NULL);
