-- Per-participant chat preferences: mute and archive.
ALTER TABLE "conversation_participants"
  ADD COLUMN "muted" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;

DROP INDEX IF EXISTS "conversation_participants_inbox";
CREATE INDEX "conversation_participants_inbox"
  ON "conversation_participants"("user_id", "last_message_at" DESC, "conversation_id" DESC)
  WHERE hidden = false AND archived = false;
CREATE INDEX "conversation_participants_archived" ON "conversation_participants"("user_id", "archived");
