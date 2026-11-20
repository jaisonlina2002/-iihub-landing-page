-- Media hardening: record whether a scanner has cleared the stored resume.
--
-- A resume is a file the person can download again, so it is held to the same
-- rule as a post attachment: a file no scanner has cleared is not served. The
-- column IS the scan state, the way the storage area is for an attachment.
--
-- Existing rows are 'pending': nothing was scanned, so nothing is served until
-- it is re-scanned or replaced.
ALTER TABLE "user_resumes"
  ADD COLUMN "scan_status" varchar(20) NOT NULL DEFAULT 'pending';

ALTER TABLE "user_resumes"
  ADD CONSTRAINT "user_resumes_scan_status_check"
  CHECK ("scan_status" IN ('clean', 'pending', 'infected'));
