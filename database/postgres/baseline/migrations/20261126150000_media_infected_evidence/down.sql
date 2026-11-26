DROP INDEX IF EXISTS "post_attachments_infected_due_idx";
DROP INDEX IF EXISTS "user_resumes_infected_due_idx";
DROP INDEX IF EXISTS "org_logos_infected_due_idx";
DROP INDEX IF EXISTS "media_assets_infected_due_idx";
ALTER TABLE "post_attachments" DROP CONSTRAINT IF EXISTS "post_attachments_sha256_status_check",
    DROP COLUMN IF EXISTS "sha256", DROP COLUMN IF EXISTS "sha256_status", DROP COLUMN IF EXISTS "scan_engine",
    DROP COLUMN IF EXISTS "scan_detection", DROP COLUMN IF EXISTS "quarantined_until", DROP COLUMN IF EXISTS "investigation_hold";
ALTER TABLE "user_resumes" DROP CONSTRAINT IF EXISTS "user_resumes_sha256_status_check",
    DROP COLUMN IF EXISTS "sha256", DROP COLUMN IF EXISTS "sha256_status", DROP COLUMN IF EXISTS "scan_engine",
    DROP COLUMN IF EXISTS "scan_detection", DROP COLUMN IF EXISTS "quarantined_until", DROP COLUMN IF EXISTS "investigation_hold";
ALTER TABLE "org_logos" DROP CONSTRAINT IF EXISTS "org_logos_sha256_status_check",
    DROP COLUMN IF EXISTS "sha256", DROP COLUMN IF EXISTS "sha256_status", DROP COLUMN IF EXISTS "scan_engine",
    DROP COLUMN IF EXISTS "scan_detection", DROP COLUMN IF EXISTS "quarantined_until", DROP COLUMN IF EXISTS "investigation_hold";
ALTER TABLE "media_assets" DROP CONSTRAINT IF EXISTS "media_assets_source_sha256_status_check",
    DROP COLUMN IF EXISTS "source_sha256", DROP COLUMN IF EXISTS "source_sha256_status", DROP COLUMN IF EXISTS "master_sha256",
    DROP COLUMN IF EXISTS "scan_engine", DROP COLUMN IF EXISTS "scan_detection", DROP COLUMN IF EXISTS "quarantined_until",
    DROP COLUMN IF EXISTS "investigation_hold";
