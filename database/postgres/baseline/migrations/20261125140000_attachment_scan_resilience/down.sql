ALTER TABLE "post_attachments" DROP COLUMN IF EXISTS "last_scan_error";
ALTER TABLE "post_attachments" DROP COLUMN IF EXISTS "last_scan_error_at";
ALTER TABLE "post_attachments" DROP CONSTRAINT IF EXISTS "post_attachments_scan_status_check";
ALTER TABLE "post_attachments"
    ADD CONSTRAINT "post_attachments_scan_status_check"
        CHECK ("scan_status" IN ('pending', 'clean', 'infected', 'failed'));
ALTER TABLE "user_resumes" DROP CONSTRAINT IF EXISTS "user_resumes_scan_status_check";
ALTER TABLE "user_resumes" ADD CONSTRAINT "user_resumes_scan_status_check"
    CHECK ("scan_status" IN ('pending', 'clean', 'infected', 'failed'));
ALTER TABLE "org_logos" DROP CONSTRAINT IF EXISTS "org_logos_scan_status_check";
ALTER TABLE "org_logos" ADD CONSTRAINT "org_logos_scan_status_check"
    CHECK ("scan_status" IN ('pending', 'clean', 'infected', 'failed'));
ALTER TABLE "media_assets" DROP CONSTRAINT IF EXISTS "media_assets_status_check";
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_status_check"
    CHECK ("status" IN ('pending', 'ready', 'rejected', 'deleted'));
DROP INDEX IF EXISTS "post_attachments_scan_expired_idx";
CREATE INDEX "post_attachments_scan_expired_idx"
    ON "post_attachments" ("scanned_at")
    WHERE "scan_status" IN ('infected', 'failed');
