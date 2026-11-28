DROP INDEX IF EXISTS "conversation_participants_archived";
DROP INDEX IF EXISTS "conversation_participants_inbox";
CREATE INDEX "conversation_participants_inbox"
  ON "conversation_participants"("user_id", "last_message_at" DESC, "conversation_id" DESC)
  WHERE hidden = false;
ALTER TABLE "conversation_participants" DROP COLUMN IF EXISTS "archived", DROP COLUMN IF EXISTS "muted";
