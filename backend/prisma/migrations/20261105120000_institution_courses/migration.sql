-- Courses and programmes an institution offers; publicly listed on its
-- page (name + type + duration only). Deleting a department unlinks its
-- courses (ON DELETE SET NULL) rather than deleting them.
-- ---------------------------------------------------------------------------

CREATE TABLE "institution_courses" (
  "id"             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "institution_id" uuid NOT NULL,
  "department_id"  uuid,
  "name"           varchar(120) NOT NULL,
  "type"           varchar(20)  NOT NULL,
  "duration"       varchar(20)  NOT NULL,
  "created_at"     timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "institution_courses_type_check"
    CHECK ("type" IN ('degree', 'diploma', 'certificate', 'doctoral', 'fellowship')),
  CONSTRAINT "institution_courses_duration_check"
    CHECK ("duration" IN ('6 months', '1 year', '2 years', '3 years', '4 years', '5 years')),
  CONSTRAINT "institution_courses_institution_id_fkey"
    FOREIGN KEY ("institution_id") REFERENCES "institutions"("institution_id")
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "institution_courses_department_id_fkey"
    FOREIGN KEY ("department_id") REFERENCES "institution_departments"("id")
    ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE INDEX "institution_courses_institution_id_idx"
  ON "institution_courses"("institution_id");
CREATE INDEX "institution_courses_department_id_idx"
  ON "institution_courses"("department_id");
