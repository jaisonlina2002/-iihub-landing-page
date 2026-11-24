-- Applications from individuals to posts published by organisation or
-- institution accounts. Free to apply; one row per person per post. The
-- applicant's resume is never copied - the receiving admin reads the
-- applicant's live profile resume at view time.
-- ---------------------------------------------------------------------------

CREATE TABLE "post_applications" (
  "id"            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "post_id"       uuid         NOT NULL,
  "applicant_id"  uuid         NOT NULL,
  "note"          varchar(2000),
  "status"        varchar(20)  NOT NULL,
  "created_at"    timestamptz  NOT NULL DEFAULT now(),
  "updated_at"    timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "post_applications_status_check"
    CHECK ("status" IN ('submitted', 'shortlisted', 'rejected', 'withdrawn')),
  CONSTRAINT "post_applications_post_id_fkey"
    FOREIGN KEY ("post_id") REFERENCES "posts"("id")
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "post_applications_applicant_id_fkey"
    FOREIGN KEY ("applicant_id") REFERENCES "users"("user_id")
    ON UPDATE CASCADE ON DELETE CASCADE
);

-- One application per person per post; also the lookup index for a post's
-- received list and for "did this person already apply".
CREATE UNIQUE INDEX "post_applications_post_id_applicant_id_key"
  ON "post_applications"("post_id", "applicant_id");
CREATE INDEX "post_applications_post_id_idx"
  ON "post_applications"("post_id");
CREATE INDEX "post_applications_applicant_id_idx"
  ON "post_applications"("applicant_id");
