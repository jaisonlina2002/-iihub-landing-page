-- Reverse order of migration.sql (M2-4-01 sprint4_foundation_schema).

-- 12) Restore the plain (non-unique) institutions domain index.
DROP INDEX "institutions_domain_key";
CREATE INDEX "institutions_domain_idx" ON "institutions"(lower((("domain")::text)));

-- 11) Drop department table.
DROP TABLE "institution_departments";

-- 10) institution_members: drop the one-active-admin rule and designation.
DROP INDEX "institution_members_one_active_admin";
ALTER TABLE "institution_members" DROP CONSTRAINT "institution_members_role_check";
ALTER TABLE "institution_members" ADD CONSTRAINT "institution_members_role_check"
  CHECK (role IN ('owner', 'admin', 'member', 'viewer'));
ALTER TABLE "institution_members" DROP COLUMN "designation";

-- 9) institutions: drop the widened type check and profile columns.
ALTER TABLE "institutions" DROP CONSTRAINT "institutions_type_check";
ALTER TABLE "institutions"
  DROP COLUMN "state", DROP COLUMN "established_year", DROP COLUMN "accreditation",
  DROP COLUMN "linkedin_url", DROP COLUMN "contact_email";

-- 8) org_members: drop the one-active-admin rule and designation.
DROP INDEX "org_members_one_active_admin";
ALTER TABLE "org_members" DROP CONSTRAINT "org_members_role_check";
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_role_check"
  CHECK (role IN ('owner', 'admin', 'member', 'viewer'));
ALTER TABLE "org_members" DROP COLUMN "designation";

-- 7) organizations: org_type back to the original four values; drop columns.
--    Incubators become 'other' (the original list has no incubator value).
UPDATE "organizations" SET "org_type" = 'other' WHERE "org_type" = 'incubator';
ALTER TABLE "organizations" DROP CONSTRAINT "organizations_org_type_check";
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_org_type_check"
  CHECK (org_type IN ('company', 'startup', 'ngo', 'other'));
ALTER TABLE "organizations" DROP CONSTRAINT "organizations_slug_key";
ALTER TABLE "organizations"
  DROP COLUMN "city", DROP COLUMN "tagline", DROP COLUMN "about",
  DROP COLUMN "industry", DROP COLUMN "size_band", DROP COLUMN "founded_year",
  DROP COLUMN "linkedin_url", DROP COLUMN "contact_email",
  DROP COLUMN "slug", DROP COLUMN "logo_url";

-- 6) Individual profile tables (cascading FKs mean no data to move back).
DROP TABLE "user_employment";
DROP TABLE "user_education";

-- 5) Re-attach the audit_log.actor_id FK.
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_fkey"
  FOREIGN KEY ("actor_id") REFERENCES "users"("user_id")
  ON UPDATE CASCADE ON DELETE RESTRICT;

-- 4) account_type: values converted to 'individual' came from org_member /
--    platform_admin; platform admins are recognised by their platform_admins
--    row. The CHECK must be the old one BEFORE the conversions run, otherwise
--    writing 'org_member' violates the new CHECK this migration added.
ALTER TABLE "users" DROP CONSTRAINT "users_account_type_check";

UPDATE "users" u SET "account_type" = 'platform_admin'
FROM "platform_admins" p
WHERE u."email" = p."email";

UPDATE "users" SET "account_type" = 'org_member' WHERE "account_type" = 'organization';
UPDATE "users" SET "account_type" = 'individual' WHERE "account_type" = 'institution';

ALTER TABLE "users" ADD CONSTRAINT "users_account_type_check"
  CHECK ("account_type" IN ('individual', 'org_member', 'platform_admin'));

-- 3) Drop the platform admins table (its rows were copied from users).
DROP TABLE "platform_admins";

-- 2) account_role: text[] -> varchar(20) (first persona wins; empty list
--    becomes NULL), default and NOT NULL removed, original 7-value CHECK
--    restored.
ALTER TABLE "users" DROP CONSTRAINT "users_account_role_check";
ALTER TABLE "users" ALTER COLUMN "account_role" DROP DEFAULT;
ALTER TABLE "users" ALTER COLUMN "account_role" DROP NOT NULL;
ALTER TABLE "users" ALTER COLUMN "account_role" TYPE varchar(20)
  USING (CASE WHEN "account_role" IS NULL OR array_length("account_role", 1) IS NULL
              THEN NULL ELSE "account_role"[1] END);
ALTER TABLE "users" ADD CONSTRAINT "users_account_role_check"
  CHECK (account_role IN ('student', 'researcher', 'employee', 'mentor',
                          'freelancer', 'college_admin', 'corporate_admin'));

-- 1) users: drop the profile + account columns and their constraints.
ALTER TABLE "users" DROP CONSTRAINT "users_visibility_check";
ALTER TABLE "users" DROP CONSTRAINT "users_username_check";
ALTER TABLE "users" DROP CONSTRAINT "users_username_key";
ALTER TABLE "users"
  DROP COLUMN "username", DROP COLUMN "username_changed_at",
  DROP COLUMN "avatar_url", DROP COLUMN "bio", DROP COLUMN "location",
  DROP COLUMN "skills", DROP COLUMN "interests", DROP COLUMN "portfolio_url",
  DROP COLUMN "social_links", DROP COLUMN "languages", DROP COLUMN "certifications",
  DROP COLUMN "visibility", DROP COLUMN "phone_verified", DROP COLUMN "terms_version",
  DROP COLUMN "last_login_at", DROP COLUMN "deleted_at";
