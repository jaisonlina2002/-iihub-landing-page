-- Reverses 20261126100000_open_signup_verified_email.
-- Run by hand only (Prisma applies forward migrations). Organisations that
-- were registered without a domain, or that share one, must be fixed before
-- the unique indexes can come back.

DROP INDEX IF EXISTS "users_verified_domain_idx";
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_verified_email_id_fkey";
ALTER TABLE "users"
  DROP COLUMN IF EXISTS "verified_email_id",
  DROP COLUMN IF EXISTS "verified_domain",
  DROP COLUMN IF EXISTS "domain_verified_at";

DROP TRIGGER IF EXISTS "users_sync_primary_email" ON "users";
DROP FUNCTION IF EXISTS "sync_primary_user_email"();
DROP TABLE IF EXISTS "user_emails";
DROP FUNCTION IF EXISTS "email_domain_of"(text);
DROP TABLE IF EXISTS "free_email_domains";

DROP INDEX IF EXISTS "institutions_domain_idx";
CREATE UNIQUE INDEX "institutions_domain_key"
  ON "institutions"(lower("domain"))
  WHERE "deleted_at" IS NULL;

DROP INDEX IF EXISTS "organizations_domain_idx";
CREATE UNIQUE INDEX "organizations_domain_key"
  ON "organizations"(lower("domain"))
  WHERE "deleted_at" IS NULL;
ALTER TABLE "organizations" ALTER COLUMN "domain" SET NOT NULL;
