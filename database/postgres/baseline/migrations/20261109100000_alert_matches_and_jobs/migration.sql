-- Dynamic custom alerts (Sprint 6).
--
-- 1. alert_match_jobs: a durable to-do list. Publishing a post adds one row in the SAME
--    transaction; a worker claims rows (SKIP LOCKED), so a restart cannot lose a match and
--    several workers never do the same post twice.
-- 2. alert_matches: one row per (alert, post) that matched. This is the record of what
--    matched. It is kept even when the alert is email-only (no bell notification), it feeds
--    the alert history page, and its emailed_at is the digest's own bookkeeping, separate
--    from the match itself.
-- 3. notification_rules.original_query: what the person typed, shown again when they edit.
-- 4. notifications.data: the small bundle the bell card shows for a match (post title,
--    author or organisation, short description, published date, alert name).
-- 5. notifications.digest_pending is dropped: alert_matches.emailed_at replaces it.

CREATE TABLE "alert_match_jobs" (
  "post_id"         UUID        NOT NULL,
  "status"          VARCHAR(10) NOT NULL DEFAULT 'pending',
  "attempts"        SMALLINT    NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "alert_match_jobs_pkey" PRIMARY KEY ("post_id"),
  CONSTRAINT "alert_match_jobs_status_check" CHECK ("status" IN ('pending', 'done', 'failed')),
  CONSTRAINT "alert_match_jobs_post_fk" FOREIGN KEY ("post_id") REFERENCES "posts" ("id") ON DELETE CASCADE
);
CREATE INDEX "alert_match_jobs_due_idx" ON "alert_match_jobs" ("next_attempt_at") WHERE "status" = 'pending';
CREATE INDEX "alert_match_jobs_created_idx" ON "alert_match_jobs" ("created_at");

CREATE TABLE "alert_matches" (
  "id"         UUID        NOT NULL DEFAULT gen_random_uuid(),
  "rule_id"    UUID        NOT NULL,
  "user_id"    UUID        NOT NULL,
  "post_id"    UUID        NOT NULL,
  "matched_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "emailed_at" TIMESTAMPTZ,
  "notified"   BOOLEAN     NOT NULL DEFAULT false,
  CONSTRAINT "alert_matches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "alert_matches_rule_fk" FOREIGN KEY ("rule_id") REFERENCES "notification_rules" ("id") ON DELETE CASCADE,
  CONSTRAINT "alert_matches_user_fk" FOREIGN KEY ("user_id") REFERENCES "users" ("user_id") ON DELETE CASCADE,
  CONSTRAINT "alert_matches_post_fk" FOREIGN KEY ("post_id") REFERENCES "posts" ("id") ON DELETE CASCADE
);
-- One match per alert and post, however many times or on however many workers it is tried.
CREATE UNIQUE INDEX "alert_matches_rule_post_key" ON "alert_matches" ("rule_id", "post_id");
-- A person's whole history, newest first.
CREATE INDEX "alert_matches_user_idx" ON "alert_matches" ("user_id", "matched_at" DESC, "id" DESC);
-- One alert's history and its count / last matched date.
CREATE INDEX "alert_matches_rule_idx" ON "alert_matches" ("rule_id", "matched_at" DESC, "id" DESC);
-- What the digest still owes a person.
CREATE INDEX "alert_matches_unemailed_idx" ON "alert_matches" ("user_id", "matched_at" DESC) WHERE "emailed_at" IS NULL;
CREATE INDEX "alert_matches_matched_at_idx" ON "alert_matches" ("matched_at");

ALTER TABLE "notification_rules" ADD COLUMN "original_query" VARCHAR(300);

ALTER TABLE "notifications" ADD COLUMN "data" JSONB;
DROP INDEX IF EXISTS "notifications_digest_pending_idx";
ALTER TABLE "notifications" DROP COLUMN "digest_pending";
