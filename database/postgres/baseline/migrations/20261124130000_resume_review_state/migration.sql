ALTER TABLE "user_education"
  ADD COLUMN "review_state" varchar(10) NOT NULL DEFAULT 'active';

ALTER TABLE "user_education"
  ADD CONSTRAINT "user_education_review_state_check"
  CHECK ("review_state" IN ('active', 'review')) NOT VALID;
ALTER TABLE "user_education" VALIDATE CONSTRAINT "user_education_review_state_check";

CREATE INDEX "user_education_user_id_review_state_idx"
  ON "user_education" ("user_id", "review_state");

ALTER TABLE "user_employment"
  ADD COLUMN "review_state" varchar(10) NOT NULL DEFAULT 'active';

ALTER TABLE "user_employment"
  ADD CONSTRAINT "user_employment_review_state_check"
  CHECK ("review_state" IN ('active', 'review')) NOT VALID;
ALTER TABLE "user_employment" VALIDATE CONSTRAINT "user_employment_review_state_check";

CREATE INDEX "user_employment_user_id_review_state_idx"
  ON "user_employment" ("user_id", "review_state");

ALTER TABLE "users"
  ADD COLUMN "legacy_review" jsonb NOT NULL DEFAULT '{}';

-- Legacy rows are 'manual' by construction and stay visible: dropping them
-- into review would hide every existing Education/Employment entry until the
-- user reviewed it. Only stale resume-imported rows are hidden.
UPDATE "user_education" AS e
SET "review_state" = 'review'
WHERE e."source" = 'resume'
  AND (e."resume_import_id" IS NULL
       OR e."resume_import_id" <> (
         SELECT i."id" FROM "resume_imports" i
         WHERE i."user_id" = e."user_id"
         ORDER BY i."created_at" DESC, i."id" DESC
         LIMIT 1
       ));

UPDATE "user_employment" AS e
SET "review_state" = 'review'
WHERE e."source" = 'resume'
  AND (e."resume_import_id" IS NULL
       OR e."resume_import_id" <> (
         SELECT i."id" FROM "resume_imports" i
         WHERE i."user_id" = e."user_id"
         ORDER BY i."created_at" DESC, i."id" DESC
         LIMIT 1
       ));
