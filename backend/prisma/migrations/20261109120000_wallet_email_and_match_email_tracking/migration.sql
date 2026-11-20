-- 1. Wallet emails are separate, user-controlled choices: one for credits added (top-up) and one
--    for credits spent. Both are off until the person turns them on.
ALTER TABLE "notification_preferences"
  ADD COLUMN "email_wallet_topup" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "email_wallet_spend" BOOLEAN NOT NULL DEFAULT false;

-- 2. A custom alert always appears in the person's notifications; there is no email-only alert.
--    (Email is an extra channel, the "email" column.)
UPDATE "notification_rules" SET "bell" = true WHERE NOT "bell";
ALTER TABLE "notification_rules" ADD CONSTRAINT "notification_rules_bell_check" CHECK ("bell");

-- 3. Email delivery is tracked per match. A match goes into a digest (outbox_id says which email
--    holds it, so it is not offered again while that email is on its way); it is marked emailed
--    (emailed_at) only after the email is really sent. If the email is given up on, outbox_id is
--    cleared and the match is owed again.
ALTER TABLE "alert_matches" ADD COLUMN "outbox_id" UUID;
ALTER TABLE "alert_matches" ADD CONSTRAINT "alert_matches_outbox_fk"
  FOREIGN KEY ("outbox_id") REFERENCES "email_outbox" ("id") ON DELETE SET NULL;
CREATE INDEX "alert_matches_outbox_idx" ON "alert_matches" ("outbox_id") WHERE "outbox_id" IS NOT NULL;
DROP INDEX IF EXISTS "alert_matches_unemailed_idx";
CREATE INDEX "alert_matches_owed_idx" ON "alert_matches" ("user_id", "matched_at" DESC)
  WHERE "emailed_at" IS NULL AND "outbox_id" IS NULL;
