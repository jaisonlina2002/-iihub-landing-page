-- Resume import provenance.
--
-- A resume upload used to be reconciled against a re-parse of the file it
-- replaced. That could not identify a row written by an older resume, so
-- unrelated rows survived and the "what changed" summary could not tell the
-- truth. This migration gives every imported row and field a persistent
-- owner:
--
--   resume_imports          one row per distinct uploaded file (SHA-256)
--   users.resume_field_sources
--                           { field -> resume_imports.id } for the JSON/scalar
--                           profile fields a resume wrote
--   user_education / user_employment .source + .resume_import_id
--                           'manual' (the person) or 'resume' (an import)
--
-- Existing rows are deliberately 'manual': we cannot prove which of them
-- came from a resume, and deleting a person's profile on a guess is worse
-- than keeping it. The next upload adopts rows that exactly match the
-- previous stored resume; everything else stays theirs.
--
-- No count(*) is added to a hot path. The only read is the latest import for
-- one user, served by resume_imports_user_id_created_at_idx.
--
-- Retention: resume_imports goes with the account (ON DELETE CASCADE) and with
-- the stored resume (ResumeService.remove deletes it). It holds the
-- profile-only parse and short evidence quotes, never the full file or its
-- name/email/phone.

CREATE TABLE "resume_imports" (
  "id"             uuid         NOT NULL DEFAULT gen_random_uuid(),
  "user_id"        uuid         NOT NULL,
  "checksum"       varchar(64)  NOT NULL,
  "file_name"      varchar(255),
  "file_kind"      varchar(10),
  "extractor"      varchar(40)  NOT NULL DEFAULT 'pdfjs',
  "reader"         varchar(40)  NOT NULL DEFAULT 'rules',
  "parser_version" varchar(20)  NOT NULL,
  "text_length"    integer,
  "parsed"         jsonb        NOT NULL,
  "evidence"       jsonb,
  "applied"        jsonb        NOT NULL DEFAULT '{}',
  "created_at"     timestamptz  NOT NULL DEFAULT now(),
  "updated_at"     timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "resume_imports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "resume_imports_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "resume_imports_file_kind_check"
    CHECK ("file_kind" IS NULL OR "file_kind" IN ('pdf', 'docx'))
);

CREATE UNIQUE INDEX "resume_imports_user_id_checksum_key"
  ON "resume_imports" ("user_id", "checksum");
CREATE INDEX "resume_imports_user_id_created_at_idx"
  ON "resume_imports" ("user_id", "created_at" DESC);

ALTER TABLE "user_education"
  ADD COLUMN "source" varchar(10) NOT NULL DEFAULT 'manual',
  ADD COLUMN "resume_import_id" uuid;

ALTER TABLE "user_education"
  ADD CONSTRAINT "user_education_source_check"
  CHECK ("source" IN ('manual', 'resume')) NOT VALID;
ALTER TABLE "user_education" VALIDATE CONSTRAINT "user_education_source_check";

ALTER TABLE "user_education"
  ADD CONSTRAINT "user_education_resume_import_id_fkey"
  FOREIGN KEY ("resume_import_id") REFERENCES "resume_imports"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "user_education_user_id_source_idx"
  ON "user_education" ("user_id", "source");
CREATE INDEX "user_education_resume_import_id_idx"
  ON "user_education" ("resume_import_id");

ALTER TABLE "user_employment"
  ADD COLUMN "source" varchar(10) NOT NULL DEFAULT 'manual',
  ADD COLUMN "resume_import_id" uuid;

ALTER TABLE "user_employment"
  ADD CONSTRAINT "user_employment_source_check"
  CHECK ("source" IN ('manual', 'resume')) NOT VALID;
ALTER TABLE "user_employment" VALIDATE CONSTRAINT "user_employment_source_check";

ALTER TABLE "user_employment"
  ADD CONSTRAINT "user_employment_resume_import_id_fkey"
  FOREIGN KEY ("resume_import_id") REFERENCES "resume_imports"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "user_employment_user_id_source_idx"
  ON "user_employment" ("user_id", "source");
CREATE INDEX "user_employment_resume_import_id_idx"
  ON "user_employment" ("resume_import_id");

ALTER TABLE "users"
  ADD COLUMN "resume_field_sources" jsonb NOT NULL DEFAULT '{}';
