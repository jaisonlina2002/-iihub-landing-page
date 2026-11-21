-- The hour of the daily digest (IST) and which kinds of activity go into it.
ALTER TABLE "notification_preferences"
    ADD COLUMN "email_likes" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "email_comments" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "email_connections" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "email_following" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "email_wallet" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "digest_hour" SMALLINT NOT NULL DEFAULT 9;

ALTER TABLE "notification_preferences"
    ADD CONSTRAINT "notification_preferences_digest_hour_check" CHECK ("digest_hour" BETWEEN 0 AND 23);

-- The digest job asks "who wants a digest at this hour": a partial index keeps
-- that lookup to the people who turned the digest on.
CREATE INDEX "notification_preferences_digest_hour_idx"
    ON "notification_preferences" ("digest_hour") WHERE "email_digest" = true;
