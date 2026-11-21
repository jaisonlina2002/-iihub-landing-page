-- Per-category bell switches. All default on, so nobody's notifications change.
ALTER TABLE "notification_preferences"
    ADD COLUMN "in_app_likes" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "in_app_comments" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "in_app_connections" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "in_app_following" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "in_app_wallet" BOOLEAN NOT NULL DEFAULT true;
