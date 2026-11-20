-- Sprint 4 database changes for the new sign-in / sign-up flow
-- (agreed 2026-10-11): tasks M2-4-01, 08, 09, 13, 17 and the audit session link.
--
--  1. audit_log.session_id       - ties an audit row to one login session
--  2. users.account_role         - NULLABLE: the persona is chosen at profile setup
--  3. users.oauth_sub            - UNIQUE: one Google id belongs to one account
--  4. users.auth_provider        - GitHub sign-in removed; CHECK back to email|google
--  5. users.consent_at           - NOT NULL (backfilled in the previous migration)
--  6. institutions               - becomes the institution profile table
--  7. institution_members, recognised_institutions
--  8. organizations, org_members - companies, startups, NGOs
--
-- The users.account_role CHECK still lists college_admin / corporate_admin:
-- the sign-up form drops them in M2-4-08, and the CHECK narrows with that code.

-- 1. audit_log.session_id ----------------------------------------------------
ALTER TABLE "audit_log" ADD COLUMN "session_id" uuid;
CREATE INDEX "audit_log_session_id_timestamp_idx" ON "audit_log"("session_id", "timestamp");

-- 2. persona is optional until profile setup ----------------------------------
ALTER TABLE "users" ALTER COLUMN "account_role" DROP NOT NULL;

-- 3. one provider id per account (NULLs are allowed many times) ----------------
CREATE UNIQUE INDEX "users_oauth_sub_key" ON "users"("oauth_sub");

-- 4. GitHub sign-in removed (fails loudly if any github user exists) -----------
ALTER TABLE "users" DROP CONSTRAINT "users_auth_provider_check";
ALTER TABLE "users" ADD CONSTRAINT "users_auth_provider_check"
  CHECK ("auth_provider" IN ('email', 'google'));

-- 5. consent is mandatory ------------------------------------------------------
UPDATE "users" SET "consent_at" = "created_at" WHERE "consent_at" IS NULL;
ALTER TABLE "users" ALTER COLUMN "consent_at" SET NOT NULL;

-- 6. institutions: the profile table ---------------------------------------------
ALTER TABLE "institutions" RENAME COLUMN "verification_status" TO "status";
ALTER TABLE "institutions" ALTER COLUMN "status" SET DEFAULT 'pending_approval';
UPDATE "institutions" SET "status" = 'pending_approval' WHERE "status" = 'pending';
UPDATE "institutions" SET "status" = 'approved'         WHERE "status" = 'verified';
ALTER TABLE "institutions"
  ADD COLUMN "slug"             varchar(120),
  ADD COLUMN "domain"           varchar(150),
  ADD COLUMN "logo_url"         varchar(500),
  ADD COLUMN "about"            text,
  ADD COLUMN "website"          varchar(255),
  ADD COLUMN "rejection_reason" text,
  ADD COLUMN "verified"         boolean NOT NULL DEFAULT false,
  ADD COLUMN "recognised_id"    uuid,
  ADD COLUMN "created_by"       uuid,
  ADD COLUMN "deleted_at"       timestamptz;
ALTER TABLE "institutions" ADD CONSTRAINT "institutions_status_check"
  CHECK ("status" IN ('pending_approval', 'approved', 'rejected', 'suspended'));
CREATE UNIQUE INDEX "institutions_slug_key" ON "institutions"("slug");
CREATE INDEX "institutions_domain_idx" ON "institutions"(lower("domain"));
ALTER TABLE "institutions" ADD CONSTRAINT "institutions_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 7a. recognised_institutions: the claim list ---------------------------------------
CREATE TABLE "recognised_institutions" (
  "id"                     uuid         NOT NULL DEFAULT gen_random_uuid(),
  "name"                   varchar(200) NOT NULL,
  "normalised_name"        varchar(200) NOT NULL,
  "domain"                 varchar(150),
  "city"                   varchar(100),
  "type"                   varchar(30),
  "source"                 varchar(100),
  "claimed_institution_id" uuid,
  "created_at"             timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "recognised_institutions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "recognised_institutions_normalised_name_key" ON "recognised_institutions"("normalised_name");
CREATE UNIQUE INDEX "recognised_institutions_claimed_institution_id_key" ON "recognised_institutions"("claimed_institution_id");
ALTER TABLE "recognised_institutions" ADD CONSTRAINT "recognised_institutions_claimed_institution_id_fkey"
  FOREIGN KEY ("claimed_institution_id") REFERENCES "institutions"("institution_id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "institutions" ADD CONSTRAINT "institutions_recognised_id_fkey"
  FOREIGN KEY ("recognised_id") REFERENCES "recognised_institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 7b. institution_members ---------------------------------------------------------------
CREATE TABLE "institution_members" (
  "id"             uuid        NOT NULL DEFAULT gen_random_uuid(),
  "institution_id" uuid        NOT NULL,
  "user_id"        uuid        NOT NULL,
  "role"           varchar(10) NOT NULL,
  "status"         varchar(10) NOT NULL DEFAULT 'active',
  "joined_at"      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "institution_members_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "institution_members_role_check"   CHECK ("role"   IN ('owner', 'admin', 'member', 'viewer')),
  CONSTRAINT "institution_members_status_check" CHECK ("status" IN ('invited', 'active', 'removed'))
);
CREATE UNIQUE INDEX "institution_members_institution_id_user_id_key" ON "institution_members"("institution_id", "user_id");
CREATE INDEX "institution_members_user_id_idx" ON "institution_members"("user_id");
ALTER TABLE "institution_members" ADD CONSTRAINT "institution_members_institution_id_fkey"
  FOREIGN KEY ("institution_id") REFERENCES "institutions"("institution_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "institution_members" ADD CONSTRAINT "institution_members_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 8. organizations + org_members (companies, startups, NGOs) ----------------------------
CREATE TABLE "organizations" (
  "id"               uuid         NOT NULL DEFAULT gen_random_uuid(),
  "legal_name"       varchar(200) NOT NULL,
  "domain"           varchar(150) NOT NULL,
  "address"          text,
  "website"          varchar(255),
  "org_type"         varchar(20)  NOT NULL,
  "status"           varchar(20)  NOT NULL DEFAULT 'pending_approval',
  "rejection_reason" text,
  "verified"         boolean      NOT NULL DEFAULT false,
  "created_by"       uuid,
  "deleted_at"       timestamptz,
  "created_at"       timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "organizations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organizations_org_type_check" CHECK ("org_type" IN ('company', 'startup', 'ngo', 'other')),
  CONSTRAINT "organizations_status_check"   CHECK ("status" IN ('pending_approval', 'approved', 'rejected', 'suspended'))
);
-- one organisation per domain (soft-deleted rows do not count)
CREATE UNIQUE INDEX "organizations_domain_key" ON "organizations"(lower("domain")) WHERE "deleted_at" IS NULL;
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "org_members" (
  "id"        uuid        NOT NULL DEFAULT gen_random_uuid(),
  "org_id"    uuid        NOT NULL,
  "user_id"   uuid        NOT NULL,
  "role"      varchar(10) NOT NULL,
  "status"    varchar(10) NOT NULL DEFAULT 'active',
  "joined_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "org_members_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "org_members_role_check"   CHECK ("role"   IN ('owner', 'admin', 'member', 'viewer')),
  CONSTRAINT "org_members_status_check" CHECK ("status" IN ('invited', 'active', 'removed'))
);
CREATE UNIQUE INDEX "org_members_org_id_user_id_key" ON "org_members"("org_id", "user_id");
CREATE INDEX "org_members_user_id_idx" ON "org_members"("user_id");
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_org_id_fkey"
  FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;
