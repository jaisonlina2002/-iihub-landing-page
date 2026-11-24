-- Student Directory (Institution Dashboard): where a confirmed person sits in
-- the institution.
--
-- Nothing linked an association to one of the institution's own departments
-- or courses, or said which year the person joined. The person's education
-- entry has only free text (degree_field), so filtering by it would be
-- guesswork. These three facts are set by the institution on the consented
-- association itself; no profile data is copied, except a one-time prefill of
-- admission_year from the person's PUBLIC People link to this institution
-- (org_affiliations.start_year), which the admin can correct.
--
-- All three are nullable: existing rows are unchanged until an admin fills
-- them. Removing a department or course clears the link (ON DELETE SET NULL).
-- The app checks that both belong to the association's institution and that
-- the course belongs to the department. The columns go with the row: account
-- deletion cascades the association, and the 12-month sweep of closed rows
-- takes them too.
-- ---------------------------------------------------------------------------

ALTER TABLE "institution_associations"
  ADD COLUMN "department_id"  uuid REFERENCES "institution_departments"("id") ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN "course_id"      uuid REFERENCES "institution_courses"("id") ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN "admission_year" smallint,
  ADD CONSTRAINT "institution_associations_admission_year_check"
    CHECK ("admission_year" IS NULL OR "admission_year" BETWEEN 1900 AND 2200);

-- The directory filtered by department (active rows only, keyset order).
CREATE INDEX "institution_associations_directory_department_idx"
  ON "institution_associations" ("institution_id", "department_id", "updated_at" DESC, "id" DESC)
  WHERE "status" = 'active';
-- The directory filtered by academic year (= admission year).
CREATE INDEX "institution_associations_directory_year_idx"
  ON "institution_associations" ("institution_id", "admission_year", "updated_at" DESC, "id" DESC)
  WHERE "status" = 'active';
-- Foreign-key lookups when a department or course is deleted (SET NULL),
-- so that delete never scans the whole table.
CREATE INDEX "institution_associations_department_fk_idx"
  ON "institution_associations" ("department_id") WHERE "department_id" IS NOT NULL;
CREATE INDEX "institution_associations_course_fk_idx"
  ON "institution_associations" ("course_id") WHERE "course_id" IS NOT NULL;
-- The directory's name search is a case-insensitive ILIKE on users.full_name.
-- The existing trigram index is on lower(full_name), which ILIKE cannot use, so
-- the search seq-scanned users (measured: ~55 ms at 200k users, 1M
-- associations). A trigram index on the column itself serves ILIKE directly
-- (measured: <= 12 ms, 0.2 ms when nothing matches). pg_trgm is already
-- installed by 20261108100000_search_trigram_indexes.
CREATE INDEX "users_full_name_trgm_idx" ON "users" USING gin ("full_name" gin_trgm_ops);
