-- Sprint 3 follow-ups logged at the M2-3-12 gate:
--   * users.consent_at  - T&C consent timestamp (TC_AUTH_001, Master doc 13.6.2 / DPDP)
--   * audit_log.result  - success | failure (Master doc 9.4.1 "Result")

ALTER TABLE "users" ADD COLUMN "consent_at" timestamptz;

-- Every existing account passed the mandatory T&C checkbox at sign-up
-- (RegisterDto.acceptTerms must be true), so consent happened at creation.
UPDATE "users" SET "consent_at" = "created_at" WHERE "consent_at" IS NULL;

-- DDL does not fire the row-level append-only trigger; existing rows keep
-- the default and are never updated.
ALTER TABLE "audit_log" ADD COLUMN "result" varchar(10) NOT NULL DEFAULT 'success';
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_result_check"
  CHECK ("result" IN ('success', 'failure'));
