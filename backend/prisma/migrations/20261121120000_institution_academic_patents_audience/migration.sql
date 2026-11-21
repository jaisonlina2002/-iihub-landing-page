-- Institution Workspace: courses by level, patent statistics, and
-- institution-only posts.

-- 1. Courses Offered: UG / PG / Doctorate. Nullable: courses created before
--    this read as "level not set" until the institution picks one; the old
--    "doctoral" type is clearly a doctorate.
ALTER TABLE "institution_courses" ADD COLUMN "level" VARCHAR(10);
ALTER TABLE "institution_courses"
  ADD CONSTRAINT "institution_courses_level_check" CHECK ("level" IS NULL OR "level" IN ('ug', 'pg', 'doctorate'));
UPDATE "institution_courses" SET "level" = 'doctorate' WHERE "type" = 'doctoral' AND "level" IS NULL;

-- 2. Patent statistics, as reported by the institution (not verified).
ALTER TABLE "institutions"
  ADD COLUMN "patents_filed" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "patents_published" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "patents_granted" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "patents_updated_at" TIMESTAMPTZ;
ALTER TABLE "institutions"
  ADD CONSTRAINT "institutions_patents_check"
  CHECK ("patents_filed" >= 0 AND "patents_published" >= 0 AND "patents_granted" >= 0);

-- 3. Who may read a post: everyone signed in ('public'), or only the
--    publishing institution's members and actively associated people
--    ('institution', institutions only). Existing posts stay public.
ALTER TABLE "posts" ADD COLUMN "audience" VARCHAR(15) NOT NULL DEFAULT 'public';
ALTER TABLE "posts"
  ADD CONSTRAINT "posts_audience_check" CHECK ("audience" IN ('public', 'institution'));
ALTER TABLE "posts"
  ADD CONSTRAINT "posts_audience_institution_check" CHECK ("audience" = 'public' OR "account_type" = 'institution');

-- The viewer's scope is read on every feed request: active associations and
-- memberships by user. institution_associations already has a user index;
-- this partial one covers exactly the read.
CREATE INDEX IF NOT EXISTS "institution_associations_user_active_idx"
  ON "institution_associations" ("user_id") WHERE "status" = 'active';
