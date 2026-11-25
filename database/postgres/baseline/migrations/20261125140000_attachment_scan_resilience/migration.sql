-- A scanner outage must never cost the author their file. The previous
-- 'failed' status was also used for "ClamAV could not be reached", which hid
-- the file and deleted it from quarantine. 'failed' is now only for a real
-- problem (the stored file is gone or unreadable). 'stalled' means the scan
-- could not run for three days: the file is kept, the author may still open it,
-- and a later scan or a manual re-scan can still mark it clean.
ALTER TABLE "post_attachments"
    ADD COLUMN "last_scan_error"     VARCHAR(300),
    ADD COLUMN "last_scan_error_at"  TIMESTAMPTZ,
    DROP CONSTRAINT "post_attachments_scan_status_check",
    ADD CONSTRAINT "post_attachments_scan_status_check"
        CHECK ("scan_status" IN ('pending', 'clean', 'infected', 'failed', 'stalled'));

ALTER TABLE "user_resumes" DROP CONSTRAINT "user_resumes_scan_status_check";
ALTER TABLE "user_resumes" ADD CONSTRAINT "user_resumes_scan_status_check"
    CHECK ("scan_status" IN ('pending', 'clean', 'infected', 'failed', 'stalled'));
ALTER TABLE "org_logos" DROP CONSTRAINT "org_logos_scan_status_check";
ALTER TABLE "org_logos" ADD CONSTRAINT "org_logos_scan_status_check"
    CHECK ("scan_status" IN ('pending', 'clean', 'infected', 'failed', 'stalled'));
ALTER TABLE "media_assets" DROP CONSTRAINT IF EXISTS "media_assets_status_check";
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_status_check"
    CHECK ("status" IN ('pending', 'ready', 'rejected', 'stalled', 'deleted'));

-- Stalled rows follow the same 30-day purge as failed and infected rows.
DROP INDEX IF EXISTS "post_attachments_scan_expired_idx";
CREATE INDEX "post_attachments_scan_expired_idx"
    ON "post_attachments" ("scanned_at")
    WHERE "scan_status" IN ('infected', 'failed', 'stalled');
