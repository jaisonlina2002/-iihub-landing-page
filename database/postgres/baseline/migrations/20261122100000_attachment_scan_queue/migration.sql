-- Post attachments are scanned in the background (async container), not
-- inside the upload request, and the result is kept here instead of being
-- worked out from where the file sits on disk on every list.
--
-- scan_status: pending (waiting for the scanner), clean, infected, failed
-- (could not be scanned: scanner down too long, or the waiting file was lost).
-- Existing rows start as pending: the worker's first pass marks a file that
-- is already in the clean area as clean without scanning it again.
--
-- Infected and failed rows (and their files) are deleted 30 days after the
-- scan (scanned_at). Hot path: the worker's claim query, on a partial index
-- that holds only pending rows.
ALTER TABLE "post_attachments"
    ADD COLUMN "scan_status"   VARCHAR(10) NOT NULL DEFAULT 'pending',
    ADD COLUMN "scan_attempts" SMALLINT    NOT NULL DEFAULT 0,
    ADD COLUMN "next_scan_at"  TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN "scanned_at"    TIMESTAMPTZ,
    ADD CONSTRAINT "post_attachments_scan_status_check"
        CHECK ("scan_status" IN ('pending', 'clean', 'infected', 'failed'));

CREATE INDEX "post_attachments_scan_due_idx" ON "post_attachments" ("next_scan_at") WHERE "scan_status" = 'pending';
CREATE INDEX "post_attachments_scan_expired_idx" ON "post_attachments" ("scanned_at") WHERE "scan_status" IN ('infected', 'failed');
