-- Custom alert matches in the notification centre get their own on/off switch (on by default),
-- like the other kinds of activity. Matches are recorded and listed in the alerts window either way.
ALTER TABLE "notification_preferences" ADD COLUMN "in_app_alerts" BOOLEAN NOT NULL DEFAULT true;
