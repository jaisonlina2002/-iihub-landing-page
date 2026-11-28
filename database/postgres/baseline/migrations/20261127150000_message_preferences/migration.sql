-- Settings -> Message preferences.
ALTER TABLE "messaging_settings"
  ADD COLUMN "read_receipts" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "typing_indicators" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "suggestions" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "nudges" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "focused_inbox" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "post_context" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "sender_scope" VARCHAR(16) NOT NULL DEFAULT 'connections',
  ADD COLUMN "auto_archive_days" SMALLINT NOT NULL DEFAULT 0;
