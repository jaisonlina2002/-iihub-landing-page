-- Update generated search_tsv to also exclude body for NDA_REQUIRED posts
-- (new accessPolicy field) and fail-closed for invalid accessPolicy values.
-- Preserves legacy ip/patentStatus gating for records without accessPolicy.

ALTER TABLE "posts" DROP COLUMN IF EXISTS "search_tsv";

ALTER TABLE "posts"
  ADD COLUMN "search_tsv" tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('iihub_english', coalesce("title", '')), 'A') ||
    setweight(
      to_tsvector(
        'iihub_english',
        CASE
          WHEN "post_type" IN ('ug_stem_project', 'pg_project', 'thesis', 'research_paper', 'startup_idea', 'startup_venture', 'problem_statement')
           AND (
             ("details" ? 'accessPolicy'
              AND lower(btrim(coalesce("details"->>'accessPolicy', ''))) <> 'public')
             OR
             (
               NOT ("details" ? 'accessPolicy')
               AND (
                 lower(btrim(coalesce("details"->>'ip', ''))) IN ('ready for patent', 'patented')
                 OR lower(btrim(coalesce("details"->>'patentStatus', ''))) IN ('ready_for_patent', 'patented')
               )
             )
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