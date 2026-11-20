-- Reverse order of migration.sql.
DROP TABLE "org_members";
DROP TABLE "organizations";
DROP TABLE "institution_members";

ALTER TABLE "institutions" DROP CONSTRAINT "institutions_recognised_id_fkey";
DROP TABLE "recognised_institutions";
ALTER TABLE "institutions" DROP CONSTRAINT "institutions_created_by_fkey";
DROP INDEX "institutions_domain_idx";
DROP INDEX "institutions_slug_key";
ALTER TABLE "institutions" DROP CONSTRAINT "institutions_status_check";
ALTER TABLE "institutions"
  DROP COLUMN "slug", DROP COLUMN "domain", DROP COLUMN "logo_url", DROP COLUMN "about",
  DROP COLUMN "website", DROP COLUMN "rejection_reason", DROP COLUMN "verified",
  DROP COLUMN "recognised_id", DROP COLUMN "created_by", DROP COLUMN "deleted_at";
UPDATE "institutions" SET "status" = 'pending'  WHERE "status" = 'pending_approval';
UPDATE "institutions" SET "status" = 'verified' WHERE "status" = 'approved';
ALTER TABLE "institutions" ALTER COLUMN "status" SET DEFAULT 'pending';
ALTER TABLE "institutions" RENAME COLUMN "status" TO "verification_status";

ALTER TABLE "users" ALTER COLUMN "consent_at" DROP NOT NULL;

ALTER TABLE "users" DROP CONSTRAINT "users_auth_provider_check";
ALTER TABLE "users" ADD CONSTRAINT "users_auth_provider_check"
  CHECK ("auth_provider" IN ('email', 'google', 'github'));

DROP INDEX "users_oauth_sub_key";

-- Users who skipped profile setup have no persona; give them the default before NOT NULL returns.
UPDATE "users" SET "account_role" = 'student' WHERE "account_role" IS NULL;
ALTER TABLE "users" ALTER COLUMN "account_role" SET NOT NULL;

DROP INDEX "audit_log_session_id_timestamp_idx";
ALTER TABLE "audit_log" DROP COLUMN "session_id";
