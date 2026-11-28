DROP TABLE IF EXISTS "message_deletions";
ALTER TABLE "messages" DROP COLUMN IF EXISTS "deleted_at", DROP COLUMN IF EXISTS "edited_at";
