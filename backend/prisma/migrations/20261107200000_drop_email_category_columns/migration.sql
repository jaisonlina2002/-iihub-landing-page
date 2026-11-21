-- What goes into the email digest is chosen through custom alerts (an alert can be
-- sent by email, up to 5 per person), not by a fixed switch per kind of activity.
ALTER TABLE "notification_preferences"
    DROP COLUMN "email_likes",
    DROP COLUMN "email_comments",
    DROP COLUMN "email_connections",
    DROP COLUMN "email_following",
    DROP COLUMN "email_wallet";
