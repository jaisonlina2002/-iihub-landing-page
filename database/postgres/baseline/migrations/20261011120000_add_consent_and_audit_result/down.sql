ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_result_check";
ALTER TABLE "audit_log" DROP COLUMN "result";
ALTER TABLE "users" DROP COLUMN "consent_at";
