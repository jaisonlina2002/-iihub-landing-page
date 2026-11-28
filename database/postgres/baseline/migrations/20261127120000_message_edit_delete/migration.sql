-- Edit window, delete-for-everyone and per-user deletions for direct messages.
ALTER TABLE "messages"
  ADD COLUMN "edited_at" TIMESTAMPTZ,
  ADD COLUMN "deleted_at" TIMESTAMPTZ;

CREATE TABLE "message_deletions" (
  "message_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "message_deletions_pkey" PRIMARY KEY ("message_id", "user_id"),
  CONSTRAINT "message_deletions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
  CONSTRAINT "message_deletions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE INDEX "message_deletions_user" ON "message_deletions"("user_id");
