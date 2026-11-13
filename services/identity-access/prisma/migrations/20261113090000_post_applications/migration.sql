-- A person's interest in a job or internship opening: the Apply button of
-- that post.
--
-- One row per (post, applicant): the row is what keeps the button dimmed and
-- stops a second request. It is deleted with the post (cascade) and with the
-- applicant's account (cascade), so a deleted account leaves no application
-- behind.
--
-- Hand-written; apply with `prisma migrate deploy`, never `prisma migrate dev`
-- (docs/engineering-baseline.md, rule 11).
CREATE TABLE "post_applications" (
  "id"           uuid        NOT NULL DEFAULT gen_random_uuid(),
  "post_id"      uuid        NOT NULL,
  "applicant_id" uuid        NOT NULL,
  "created_at"   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "post_applications_pkey" PRIMARY KEY ("id")
);

-- One application per person per post: the database itself refuses a second.
CREATE UNIQUE INDEX "post_applications_post_id_applicant_id_key"
  ON "post_applications" ("post_id", "applicant_id");

-- The applicant's own list of applications.
CREATE INDEX "post_applications_applicant_id_idx"
  ON "post_applications" ("applicant_id");

ALTER TABLE "post_applications"
  ADD CONSTRAINT "post_applications_post_id_fkey"
  FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "post_applications"
  ADD CONSTRAINT "post_applications_applicant_id_fkey"
  FOREIGN KEY ("applicant_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
