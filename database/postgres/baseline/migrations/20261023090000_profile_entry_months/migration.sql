-- Profile setup: education and work entries now carry a month as well as a
-- year (the form collects MMM-YYYY).
--
-- Both columns are optional: rows written before this change keep only a
-- year, and a person may know only the year. A current role or course is still
-- expressed by the missing end year, as before.
ALTER TABLE "user_education"
  ADD COLUMN "start_month" smallint,
  ADD COLUMN "end_month"   smallint;
ALTER TABLE "user_education"
  ADD CONSTRAINT "user_education_start_month_check" CHECK ("start_month" BETWEEN 1 AND 12),
  ADD CONSTRAINT "user_education_end_month_check"   CHECK ("end_month"   BETWEEN 1 AND 12);

ALTER TABLE "user_employment"
  ADD COLUMN "start_month" smallint,
  ADD COLUMN "end_month"   smallint;
ALTER TABLE "user_employment"
  ADD CONSTRAINT "user_employment_start_month_check" CHECK ("start_month" BETWEEN 1 AND 12),
  ADD CONSTRAINT "user_employment_end_month_check"   CHECK ("end_month"   BETWEEN 1 AND 12);
