-- Email (Sprint 6): the daily digest and the immediate emails for critical decisions.
--
-- Nothing calls the mail provider inside a user's request. A writer puts a row in
-- email_outbox (the dedupe key makes a repeat a no-op) and a worker sends it later, so
-- a slow or down provider never slows a page, and an email is sent once.

-- A notification that came from an alert the person wanted by email, not yet sent.
ALTER TABLE "notifications" ADD COLUMN "digest_pending" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "notifications_digest_pending_idx" ON "notifications" ("user_id", "created_at")
  WHERE "digest_pending" AND "deleted_at" IS NULL;

-- The day (India) a person's last digest was claimed; a second worker sees it and skips them.
ALTER TABLE "notification_preferences" ADD COLUMN "last_digest_on" DATE;
CREATE INDEX "notification_preferences_digest_due_idx" ON "notification_preferences" ("digest_hour", "user_id")
  WHERE "email_digest";

CREATE TABLE "email_outbox" (
  "id"              UUID         NOT NULL DEFAULT gen_random_uuid(),
  "user_id"         UUID         NOT NULL,
  "kind"            VARCHAR(20)  NOT NULL,
  "subject"         VARCHAR(200) NOT NULL,
  "html"            TEXT         NOT NULL,
  "text"            TEXT         NOT NULL,
  "dedupe_key"      VARCHAR(120) NOT NULL,
  "status"          VARCHAR(10)  NOT NULL DEFAULT 'pending',
  "attempts"        SMALLINT     NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMPTZ  NOT NULL DEFAULT now(),
  "sent_at"         TIMESTAMPTZ,
  "created_at"      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "email_outbox_kind_check" CHECK ("kind" IN ('digest', 'critical')),
  CONSTRAINT "email_outbox_status_check" CHECK ("status" IN ('pending', 'sent', 'failed')),
  CONSTRAINT "email_outbox_user_fk" FOREIGN KEY ("user_id") REFERENCES "users" ("user_id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "email_outbox_dedupe_key_key" ON "email_outbox" ("dedupe_key");
-- The worker's one question: what is due now?
CREATE INDEX "email_outbox_due_idx" ON "email_outbox" ("next_attempt_at") WHERE "status" = 'pending';
CREATE INDEX "email_outbox_created_idx" ON "email_outbox" ("created_at");
CREATE INDEX "email_outbox_user_idx" ON "email_outbox" ("user_id");
