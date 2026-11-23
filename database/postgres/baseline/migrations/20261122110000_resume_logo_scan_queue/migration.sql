-- Resumes and organisation logos are scanned in the background (async
-- container), like post attachments, instead of inside the upload request.
-- Same columns and rules: libs/storage/scan-queue.ts.
--
-- Existing resumes keep their status; a 'pending' one (scanner was down at
-- upload, never retried before) is now picked up and scanned. Existing logos
-- start as 'pending': the worker's first pass marks a logo whose file is
-- already in the clean area as clean without scanning it again.

-- user_resumes: scan_status exists; add the queue columns and 'failed'.
ALTER TABLE "user_resumes"
    ADD COLUMN "scan_attempts" SMALLINT    NOT NULL DEFAULT 0,
    ADD COLUMN "next_scan_at"  TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN "scanned_at"    TIMESTAMPTZ;
ALTER TABLE "user_resumes" DROP CONSTRAINT "user_resumes_scan_status_check";
ALTER TABLE "user_resumes" ADD CONSTRAINT "user_resumes_scan_status_check"
    CHECK ("scan_status" IN ('pending', 'clean', 'infected', 'failed'));
UPDATE "user_resumes" SET "scanned_at" = "uploaded_at" WHERE "scan_status" IN ('clean', 'infected');
CREATE INDEX "user_resumes_scan_due_idx" ON "user_resumes" ("next_scan_at") WHERE "scan_status" = 'pending';
CREATE INDEX "user_resumes_scan_expired_idx" ON "user_resumes" ("scanned_at") WHERE "scan_status" IN ('infected', 'failed');

-- org_logos
ALTER TABLE "org_logos"
    ADD COLUMN "scan_status"   VARCHAR(10) NOT NULL DEFAULT 'pending',
    ADD COLUMN "scan_attempts" SMALLINT    NOT NULL DEFAULT 0,
    ADD COLUMN "next_scan_at"  TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN "scanned_at"    TIMESTAMPTZ,
    ADD CONSTRAINT "org_logos_scan_status_check"
        CHECK ("scan_status" IN ('pending', 'clean', 'infected', 'failed'));
CREATE INDEX "org_logos_scan_due_idx" ON "org_logos" ("next_scan_at") WHERE "scan_status" = 'pending';
CREATE INDEX "org_logos_scan_expired_idx" ON "org_logos" ("scanned_at") WHERE "scan_status" IN ('infected', 'failed');
