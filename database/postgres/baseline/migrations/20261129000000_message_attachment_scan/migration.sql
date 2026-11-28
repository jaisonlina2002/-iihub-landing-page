-- Move chat attachments to quarantine + async ClamAV scan pipeline.
ALTER TABLE "message_attachments"
  ALTER COLUMN "scan_status" SET DEFAULT 'pending',
  ADD COLUMN "scan_attempts" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "next_scan_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN "scanned_at" TIMESTAMPTZ,
  ADD COLUMN "sha256" CHAR(64),
  ADD COLUMN "sha256_status" VARCHAR(24),
  ADD COLUMN "scan_engine" VARCHAR(80),
  ADD COLUMN "scan_detection" VARCHAR(128),
  ADD COLUMN "quarantined_until" TIMESTAMPTZ,
  ADD COLUMN "investigation_hold" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "last_scan_error" VARCHAR(300),
  ADD COLUMN "last_scan_error_at" TIMESTAMPTZ;

CREATE INDEX "message_attachments_scan_due_idx"
  ON "message_attachments"("next_scan_at")
  WHERE ("scan_status" IN ('pending', 'stalled'));

CREATE INDEX "message_attachments_scan_expired_idx"
  ON "message_attachments"("scanned_at")
  WHERE ("scan_status" IN ('infected', 'failed', 'stalled'));

CREATE INDEX "message_attachments_infected_due_idx"
  ON "message_attachments"("quarantined_until")
  WHERE ("scan_status" = 'infected' AND "investigation_hold" = false);
