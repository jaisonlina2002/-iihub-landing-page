-- Wallet emails (credits added, credits spent) are queued like the other emails.
ALTER TABLE "email_outbox" DROP CONSTRAINT "email_outbox_kind_check";
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_kind_check" CHECK ("kind" IN ('digest', 'critical', 'wallet'));
