-- Resumes move out of the database into the media store
-- (documents/resumes/<ab>/<cd>/<storage_ref> under the media root).
--
-- storage_ref names the stored file. content becomes optional: it keeps only
-- resumes uploaded before this change, until the API's startup backfill
-- writes each one to the media store and clears it. A row always has one or
-- the other.
ALTER TABLE "user_resumes"
  ADD COLUMN "storage_ref" UUID,
  ALTER COLUMN "content" DROP NOT NULL;

ALTER TABLE "user_resumes"
  ADD CONSTRAINT "user_resumes_storage_ref_key" UNIQUE ("storage_ref");

ALTER TABLE "user_resumes"
  ADD CONSTRAINT "user_resumes_file_check" CHECK ("content" IS NOT NULL OR "storage_ref" IS NOT NULL);
