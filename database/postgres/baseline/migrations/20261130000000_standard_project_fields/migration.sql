-- Standard project fields for the seven project post types.
--
-- 1. Existing posts get the standard keys from their older per-type keys, only
--    where a standard key is missing (safe to run twice):
--      ipProtection  <- patentStatus / ip
--      accessPolicy  <- the old NDA rule (ip "Ready for patent"/"Patented" or
--                       patentStatus READY_FOR_PATENT/PATENTED => NDA_REQUIRED,
--                       otherwise PUBLIC), so no post changes who can read it
--      projectStage  <- projectStatus / publication / stage / productStage
--    The old keys stay in `details` (unused from now on).
-- 2. posts.search_tsv is rebuilt on accessPolicy alone: the body of a project
--    post is left out of search unless accessPolicy is "PUBLIC" (any case);
--    a post without accessPolicy is public, as in isNdaGated().

UPDATE "posts" p
SET "details" = p."details" || jsonb_strip_nulls(jsonb_build_object(
  'ipProtection',
  CASE WHEN p."details" ? 'ipProtection' THEN NULL ELSE
    CASE
      WHEN lower(btrim(coalesce(p."details"->>'patentStatus', ''))) = 'patented'
        OR lower(btrim(coalesce(p."details"->>'ip', ''))) = 'patented' THEN 'PATENTED'
      WHEN lower(btrim(coalesce(p."details"->>'patentStatus', ''))) = 'ready_for_patent'
        OR lower(btrim(coalesce(p."details"->>'ip', ''))) = 'ready for patent' THEN 'PATENT_PENDING'
      WHEN lower(btrim(coalesce(p."details"->>'ip', ''))) = 'open source' THEN 'OPEN_SOURCE'
    END
  END,
  'accessPolicy',
  CASE WHEN p."details" ? 'accessPolicy' THEN NULL ELSE
    CASE
      WHEN lower(btrim(coalesce(p."details"->>'ip', ''))) IN ('ready for patent', 'patented')
        OR lower(btrim(coalesce(p."details"->>'patentStatus', ''))) IN ('ready_for_patent', 'patented')
      THEN 'NDA_REQUIRED'
      ELSE 'PUBLIC'
    END
  END,
  'projectStage',
  CASE WHEN p."details" ? 'projectStage' THEN NULL ELSE
    CASE p."post_type"
      WHEN 'ug_stem_project' THEN CASE btrim(coalesce(p."details"->>'projectStatus', ''))
        WHEN 'Concept' THEN 'Idea'
        WHEN 'Prototype' THEN 'Prototype'
        WHEN 'Lab validated' THEN 'Testing'
        WHEN 'Field tested' THEN 'Testing'
      END
      WHEN 'pg_project' THEN CASE btrim(coalesce(p."details"->>'projectStatus', ''))
        WHEN 'Literature review' THEN 'Research'
        WHEN 'Simulation' THEN 'Development'
        WHEN 'Prototype' THEN 'Development'
        WHEN 'Results ready' THEN 'Results'
      END
      WHEN 'research_paper' THEN CASE btrim(coalesce(p."details"->>'publication', ''))
        WHEN 'Preprint' THEN 'Drafting'
        WHEN 'Under review' THEN 'Submitted'
        WHEN 'Accepted' THEN 'Submitted'
        WHEN 'Published' THEN 'Published'
      END
      WHEN 'startup_idea' THEN CASE btrim(coalesce(p."details"->>'stage', ''))
        WHEN 'Idea' THEN 'Idea'
        WHEN 'Canvas' THEN 'Validation'
        WHEN 'Proof-of-concept wireframe' THEN 'Prototype'
      END
      WHEN 'startup_venture' THEN CASE btrim(coalesce(p."details"->>'productStage', ''))
        WHEN 'Alpha' THEN 'Alpha'
        WHEN 'Pilot' THEN 'Pilot'
        WHEN 'Commercial' THEN 'Launched'
      END
    END
  END
))
WHERE p."post_type" IN ('ug_stem_project', 'pg_project', 'thesis', 'research_paper', 'startup_idea', 'startup_venture', 'problem_statement')
  AND jsonb_typeof(p."details") = 'object'
  AND NOT (p."details" ? 'ipProtection' AND p."details" ? 'accessPolicy' AND p."details" ? 'projectStage');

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
           AND "details" ? 'accessPolicy'
           AND lower(btrim(coalesce("details"->>'accessPolicy', ''))) <> 'public'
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
