ALTER TABLE "messaging_settings"
  DROP COLUMN IF EXISTS "auto_archive_days",
  DROP COLUMN IF EXISTS "sender_scope",
  DROP COLUMN IF EXISTS "post_context",
  DROP COLUMN IF EXISTS "focused_inbox",
  DROP COLUMN IF EXISTS "nudges",
  DROP COLUMN IF EXISTS "suggestions",
  DROP COLUMN IF EXISTS "typing_indicators",
  DROP COLUMN IF EXISTS "read_receipts";
