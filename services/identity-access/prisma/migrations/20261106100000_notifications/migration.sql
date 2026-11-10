-- Notifications: one row per event an individual or org/institution admin
-- should see (likes, reshares, comments on their posts; org decisions;
-- application outcomes). Read only by the recipient, newest first, keyset
-- cursor on (created_at DESC, id DESC) - no OFFSET, no count(*).
-- ---------------------------------------------------------------------------

CREATE TABLE "notifications" (
  "id"            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "recipient_id"  uuid         NOT NULL,
  "actor_id"      uuid,
  "type"          varchar(30)  NOT NULL,
  "post_id"       uuid,
  "application_id" uuid,
  "read_at"       timestamptz,
  "created_at"    timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "notifications_recipient_id_fkey"
    FOREIGN KEY ("recipient_id") REFERENCES "users"("user_id")
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "notifications_actor_id_fkey"
    FOREIGN KEY ("actor_id") REFERENCES "users"("user_id")
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "notifications_post_id_fkey"
    FOREIGN KEY ("post_id") REFERENCES "posts"("id")
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "notifications_application_id_fkey"
    FOREIGN KEY ("application_id") REFERENCES "post_applications"("id")
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "notifications_type_check"
    CHECK ("type" IN ('like', 'reshare', 'comment', 'org_approved', 'org_rejected', 'org_suspended', 'org_reinstated', 'application_shortlisted', 'application_rejected'))
);

-- Unread-first keyset index: the bell badge and the list both filter
-- recipient_id + read_at IS NULL, ordered by created_at DESC.
CREATE INDEX "notifications_recipient_unread_idx"
  ON "notifications"("recipient_id", "created_at" DESC)
  WHERE "read_at" IS NULL;

-- Full list cursor index for when the unread rows are exhausted.
CREATE INDEX "notifications_recipient_created_idx"
  ON "notifications"("recipient_id", "created_at" DESC);
