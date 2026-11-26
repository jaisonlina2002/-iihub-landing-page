-- Infected-file evidence and the 60-day hold (media gap audit C2; plan
-- docs/architecture/media/05-media-pipeline-and-backup-plan-2026-11-26.md §8-§10).
-- Additive only: every new column is nullable or has a constant default, so
-- PostgreSQL 16 adds them without rewriting the tables and existing code keeps
-- working.
--
--   sha256 / source_sha256   SHA-256 of the exact bytes uploaded (and scanned)
--   sha256_status            'computed', or 'unavailable_historical' for rows
--                            uploaded before this migration: their original is
--                            gone or was never hashed, and a hash of a derived
--                            file (WebP) is never stored as the original's
--   master_sha256            media_assets only: the processed WebP master
--   scan_engine              e.g. 'ClamAV 1.5.4/28194' (engine/definitions)
--   scan_detection           e.g. 'Eicar-Test-Signature'
--   quarantined_until        infected files are purged after this (60 days)
--   investigation_hold       true = never purged (legal hold, open case)

ALTER TABLE "post_attachments"
    ADD COLUMN "sha256"             CHAR(64),
    ADD COLUMN "sha256_status"      VARCHAR(24),
    ADD COLUMN "scan_engine"        VARCHAR(80),
    ADD COLUMN "scan_detection"     VARCHAR(128),
    ADD COLUMN "quarantined_until"  TIMESTAMPTZ,
    ADD COLUMN "investigation_hold" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "user_resumes"
    ADD COLUMN "sha256"             CHAR(64),
    ADD COLUMN "sha256_status"      VARCHAR(24),
    ADD COLUMN "scan_engine"        VARCHAR(80),
    ADD COLUMN "scan_detection"     VARCHAR(128),
    ADD COLUMN "quarantined_until"  TIMESTAMPTZ,
    ADD COLUMN "investigation_hold" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "org_logos"
    ADD COLUMN "sha256"             CHAR(64),
    ADD COLUMN "sha256_status"      VARCHAR(24),
    ADD COLUMN "scan_engine"        VARCHAR(80),
    ADD COLUMN "scan_detection"     VARCHAR(128),
    ADD COLUMN "quarantined_until"  TIMESTAMPTZ,
    ADD COLUMN "investigation_hold" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "media_assets"
    ADD COLUMN "source_sha256"        CHAR(64),
    ADD COLUMN "source_sha256_status" VARCHAR(24),
    ADD COLUMN "master_sha256"        CHAR(64),
    ADD COLUMN "scan_engine"          VARCHAR(80),
    ADD COLUMN "scan_detection"       VARCHAR(128),
    ADD COLUMN "quarantined_until"    TIMESTAMPTZ,
    ADD COLUMN "investigation_hold"   BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "post_attachments" ADD CONSTRAINT "post_attachments_sha256_status_check"
    CHECK ("sha256_status" IN ('computed', 'unavailable_historical'));
ALTER TABLE "user_resumes" ADD CONSTRAINT "user_resumes_sha256_status_check"
    CHECK ("sha256_status" IN ('computed', 'unavailable_historical'));
ALTER TABLE "org_logos" ADD CONSTRAINT "org_logos_sha256_status_check"
    CHECK ("sha256_status" IN ('computed', 'unavailable_historical'));
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_source_sha256_status_check"
    CHECK ("source_sha256_status" IN ('computed', 'unavailable_historical'));

-- Rows that exist now were never hashed: say so explicitly. (Staging holds a
-- few dozen rows; production has none yet.)
UPDATE "post_attachments" SET "sha256_status" = 'unavailable_historical' WHERE "sha256_status" IS NULL;
UPDATE "user_resumes"     SET "sha256_status" = 'unavailable_historical' WHERE "sha256_status" IS NULL;
UPDATE "org_logos"        SET "sha256_status" = 'unavailable_historical' WHERE "sha256_status" IS NULL;
UPDATE "media_assets"     SET "source_sha256_status" = 'unavailable_historical' WHERE "source_sha256_status" IS NULL;

-- The purge reads only infected rows that are due and not on hold.
CREATE INDEX "post_attachments_infected_due_idx" ON "post_attachments" ("quarantined_until")
    WHERE "scan_status" = 'infected' AND "investigation_hold" = false;
CREATE INDEX "user_resumes_infected_due_idx" ON "user_resumes" ("quarantined_until")
    WHERE "scan_status" = 'infected' AND "investigation_hold" = false;
CREATE INDEX "org_logos_infected_due_idx" ON "org_logos" ("quarantined_until")
    WHERE "scan_status" = 'infected' AND "investigation_hold" = false;
CREATE INDEX "media_assets_infected_due_idx" ON "media_assets" ("quarantined_until")
    WHERE "status" = 'rejected' AND "reject_reason" = 'infected' AND "investigation_hold" = false;
