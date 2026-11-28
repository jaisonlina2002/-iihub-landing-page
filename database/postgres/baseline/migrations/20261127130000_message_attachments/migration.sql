-- Files shared in direct messages.
CREATE TABLE "message_attachments" (
  "id" UUID NOT NULL,
  "conversation_id" UUID NOT NULL,
  "uploader_id" UUID NOT NULL,
  "message_id" UUID,
  "file_name" VARCHAR(255) NOT NULL,
  "content_type" VARCHAR(120) NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "storage_ref" VARCHAR(255) NOT NULL,
  "scan_status" VARCHAR(12) NOT NULL DEFAULT 'clean',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "message_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "message_attachments_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
  CONSTRAINT "message_attachments_uploader_id_fkey" FOREIGN KEY ("uploader_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE NO ACTION,
  CONSTRAINT "message_attachments_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE INDEX "message_attachments_thread" ON "message_attachments"("conversation_id", "created_at" DESC);
CREATE INDEX "message_attachments_message" ON "message_attachments"("message_id");
