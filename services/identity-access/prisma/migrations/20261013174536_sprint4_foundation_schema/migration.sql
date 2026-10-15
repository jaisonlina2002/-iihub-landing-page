-- Sprint 4 foundation: final account, profile and organisation schema (M2-4-01)
-- Spec: the M2-4-01 task text (sprint re-plan 2026-10-14) plus
-- Individual_User_Flow.txt and Organisation_Institution_Flow.txt (13 Oct 2026).
-- One migration closes the schema: Sprints 5-6 and MS-03 must not change
-- these tables. Every later task reads the tables created or altered here.

-- ---------------------------------------------------------------------------
-- 1) users: profile + account columns.
--    username is NOT NULL: existing rows are backfilled from the name with
--    the same rule generateUsername() uses (below), and sign-up generates it
--    from now on (M2-4-03 refines the helper). languages / certifications
--    are jsonb arrays on the users row itself - the spec forbids the
--    user_languages / user_certifications tables. There is deliberately no
--    headline column.
-- ---------------------------------------------------------------------------
ALTER TABLE "users"
  ADD COLUMN "username"            varchar(30),
  ADD COLUMN "username_changed_at" timestamptz,
  ADD COLUMN "avatar_url"          text,
  ADD COLUMN "bio"                 text,
  ADD COLUMN "location"            varchar(150),
  ADD COLUMN "skills"              text[],
  ADD COLUMN "interests"           text[],
  ADD COLUMN "portfolio_url"       text,
  ADD COLUMN "social_links"        jsonb,          -- { linkedin, ... } https URLs only (checked in the app)
  ADD COLUMN "languages"           jsonb      NOT NULL DEFAULT '[]',
  ADD COLUMN "certifications"      jsonb      NOT NULL DEFAULT '[]',
  ADD COLUMN "visibility"          varchar(15) NOT NULL DEFAULT 'public',
  ADD COLUMN "phone_verified"      boolean     NOT NULL DEFAULT false,
  ADD COLUMN "terms_version"       varchar(20),
  ADD COLUMN "last_login_at"       timestamptz,
  ADD COLUMN "deleted_at"          timestamptz;

-- Backfill from the name with the exact rule generateUsername() uses in
-- registration.service: first.last, lower-case, keep only a-z 0-9 . _,
-- prefix "u" when it would not start with a letter, pad with "0" to at
-- least 3 characters, cut to 30, then append 2, 3, ... while the candidate
-- is already taken.
DO $$
DECLARE
  usr       record;
  base      text;
  candidate text;
  suffix    integer;
BEGIN
  FOR usr IN SELECT "user_id", "first_name", "last_name"
             FROM "users"
             WHERE "username" IS NULL LOOP
    base := lower(coalesce(usr."first_name", '') ||
                  CASE WHEN coalesce(usr."last_name", '') = ''
                       THEN '' ELSE '.' || usr."last_name" END);
    base := regexp_replace(base, '[^a-z0-9._]', '', 'g');
    IF base !~ '^[a-z]' THEN
      base := 'u' || base;
    END IF;
    WHILE length(base) < 3 LOOP
      base := base || '0';
    END LOOP;
    base := left(base, 30);

    candidate := base;
    suffix := 2;
    WHILE EXISTS (SELECT 1 FROM "users" taken WHERE taken."username" = candidate) LOOP
      candidate := left(base, 30 - length(suffix::text)) || suffix::text;
      suffix := suffix + 1;
    END LOOP;

    UPDATE "users" SET "username" = candidate WHERE "user_id" = usr."user_id";
  END LOOP;
END $$;

ALTER TABLE "users" ALTER COLUMN "username" SET NOT NULL;
ALTER TABLE "users" ADD CONSTRAINT "users_username_key"
  UNIQUE ("username");
ALTER TABLE "users" ADD CONSTRAINT "users_username_check"
  CHECK ("username" ~ '^[a-z][a-z0-9._]{2,29}$');
ALTER TABLE "users" ADD CONSTRAINT "users_visibility_check"
  CHECK ("visibility" IN ('public', 'college_only', 'restricted'));

-- ---------------------------------------------------------------------------
-- 2) users.account_role: varchar -> text[] of the five individual personas.
--    The old CHECK lists college_admin / corporate_admin and references the
--    column as text, so it must be dropped before the type change.
--    Existing single values convert to one-item lists (no rows today carry
--    the retired admin personas; the conversion below is written so a
--    production-like database migrates the same way).
-- ---------------------------------------------------------------------------
ALTER TABLE "users" DROP CONSTRAINT "users_account_role_check";

-- Existing single values convert to one-item lists. The retired admin
-- personas (college_admin / corporate_admin) are NOT carried over - those
-- users fall back to "no personas yet" and pick personas in profile setup.
ALTER TABLE "users" ALTER COLUMN "account_role" TYPE text[]
  USING (CASE WHEN "account_role" IS NULL
                OR "account_role" IN ('college_admin', 'corporate_admin')
              THEN ARRAY[]::text[]
              ELSE ARRAY["account_role"] END);

ALTER TABLE "users" ALTER COLUMN "account_role" SET DEFAULT ARRAY[]::text[];
ALTER TABLE "users" ALTER COLUMN "account_role" SET NOT NULL;

ALTER TABLE "users" ADD CONSTRAINT "users_account_role_check"
  CHECK ("account_role" <@ ARRAY['student', 'researcher', 'employee', 'mentor', 'freelancer']);

-- ---------------------------------------------------------------------------
-- 3) platform_admins: seeded only, own sign-in and own cookies (M2-4-02/21).
--    Platform admins are NOT users rows; their account_type is retired.
-- ---------------------------------------------------------------------------
CREATE TABLE "platform_admins" (
  "id"            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "email"         varchar(150) NOT NULL,
  "full_name"     varchar(150) NOT NULL,
  "password_hash" varchar(255) NOT NULL,
  "role"          varchar(20)  NOT NULL DEFAULT 'super_admin',
  "status"        varchar(20)  NOT NULL DEFAULT 'active',
  "last_login_at" timestamptz,
  "created_by"    uuid,
  "created_at"    timestamptz  NOT NULL DEFAULT now(),
  "updated_at"          timestamptz NOT NULL,
  CONSTRAINT "platform_admins_email_key" UNIQUE ("email"),
  CONSTRAINT "platform_admins_role_check" CHECK ("role" = 'super_admin'),
  CONSTRAINT "platform_admins_status_check" CHECK ("status" IN ('active', 'suspended'))
);

-- Move any existing platform admins off the users table first.
INSERT INTO "platform_admins" ("email", "full_name", "password_hash", "created_at", "updated_at")
SELECT "email", "full_name", "password_hash", "created_at", "updated_at"
FROM "users"
WHERE "account_type" = 'platform_admin' AND "password_hash" IS NOT NULL
ON CONFLICT ("email") DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4) users.account_type: individual | organization | institution.
--    org_member and platform_admin are retired: membership lives in
--    org_members / institution_members, platform admins live in
--    platform_admins.
-- ---------------------------------------------------------------------------
UPDATE "users" SET "account_type" = 'individual'
WHERE "account_type" IN ('org_member', 'platform_admin');

ALTER TABLE "users" DROP CONSTRAINT "users_account_type_check";
ALTER TABLE "users" ADD CONSTRAINT "users_account_type_check"
  CHECK ("account_type" IN ('individual', 'organization', 'institution'));

-- ---------------------------------------------------------------------------
-- 5) audit_log: drop the FK to users. actor_id stays as a column;
--    actor_type (user | admin | system) disambiguates because admin actors
--    live in platform_admins, which has no users row.
-- ---------------------------------------------------------------------------
ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_actor_id_fkey";

-- ---------------------------------------------------------------------------
-- 6) Individual profile block: education and experience rows.
--    Languages, certifications and the career profile are jsonb columns on
--    users (section 1) - the spec forbids separate tables for them.
--    verified_at + verified_email_hash power the "Verified employee" /
--    college badge (work- or college-domain email OTP). The partial unique
--    index makes one hashed email verify exactly one row per table.
-- ---------------------------------------------------------------------------

-- Education block (Individual_User_Flow "Education block").
CREATE TABLE "user_education" (
  "id"                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id"             uuid NOT NULL,
  "institution_name"    varchar(200) NOT NULL,
  "institution_id"      uuid,
  "qualification_level" varchar(30)  NOT NULL,
  "degree_field"        text,
  "start_year"          integer,
  "end_year"            integer,
  "grade"               varchar(50),
  "verified_at"         timestamptz,
  "verified_email_hash" varchar(128),
  CONSTRAINT "user_education_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("user_id")
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "user_education_institution_id_fkey"
    FOREIGN KEY ("institution_id") REFERENCES "institutions"("institution_id")
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "user_education_qualification_level_check"
    CHECK ("qualification_level" IN
           ('school', 'higher_secondary', 'diploma', 'bachelor', 'master', 'phd'))
);
CREATE INDEX "user_education_user_id_idx" ON "user_education"("user_id");
CREATE INDEX "user_education_institution_id_idx" ON "user_education"("institution_id");
CREATE UNIQUE INDEX "user_education_verified_email_hash_key"
  ON "user_education"("verified_email_hash")
  WHERE "verified_email_hash" IS NOT NULL;

-- Experience block (Organisation flow, user_employment).
CREATE TABLE "user_employment" (
  "id"                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id"             uuid NOT NULL,
  "organisation_name"   varchar(200) NOT NULL,
  "organization_id"     uuid,
  "institution_id"      uuid,
  "title"               varchar(150) NOT NULL,
  "description"         text,
  "employment_type"     varchar(30),
  "start_year"          integer,
  "end_year"            integer,
  "verified_at"         timestamptz,
  "verified_email_hash" varchar(128),
  CONSTRAINT "user_employment_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("user_id")
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "user_employment_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "user_employment_institution_id_fkey"
    FOREIGN KEY ("institution_id") REFERENCES "institutions"("institution_id")
    ON UPDATE CASCADE ON DELETE SET NULL
);
CREATE INDEX "user_employment_user_id_idx" ON "user_employment"("user_id");
CREATE INDEX "user_employment_organization_id_idx" ON "user_employment"("organization_id");
CREATE INDEX "user_employment_institution_id_idx" ON "user_employment"("institution_id");
CREATE UNIQUE INDEX "user_employment_verified_email_hash_key"
  ON "user_employment"("verified_email_hash")
  WHERE "verified_email_hash" IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 7) organizations: public profile columns (Organisation flow, Profile
--    setup steps 1-2) and org_type gains incubator.
-- ---------------------------------------------------------------------------
ALTER TABLE "organizations"
  ADD COLUMN "city"          varchar(100),
  ADD COLUMN "tagline"       varchar(300),
  ADD COLUMN "about"         text,
  ADD COLUMN "industry"      varchar(100),
  ADD COLUMN "size_band"     varchar(30),
  ADD COLUMN "founded_year"  smallint,
  ADD COLUMN "linkedin_url"  varchar(255),
  ADD COLUMN "contact_email" varchar(150),
  ADD COLUMN "slug"          varchar(120),
  ADD COLUMN "logo_url"      varchar(500);

ALTER TABLE "organizations" ADD CONSTRAINT "organizations_slug_key"
  UNIQUE ("slug");

ALTER TABLE "organizations" DROP CONSTRAINT "organizations_org_type_check";
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_org_type_check"
  CHECK ("org_type" IN ('company', 'startup', 'ngo', 'other', 'incubator'));

-- ---------------------------------------------------------------------------
-- 8) org_members: exactly ONE active admin per organisation, with
--    designation. Role is admin only (no member / owner / viewer rows:
--    member accounts and invites are deferred to MS-03). The partial unique
--    index allows a replacement only after the previous row is no longer
--    active.
-- ---------------------------------------------------------------------------
ALTER TABLE "org_members" ADD COLUMN "designation" varchar(100);

-- Legacy rows (owner / member / viewer, several active people per organisation)
-- must be converted BEFORE the admin-only CHECK and the one-active-admin index
-- can be created. Per organisation the best-ranked active person (owner, then
-- admin, then member, then viewer; earliest joined first) stays the one active
-- admin; every other active person is marked removed; then every row becomes
-- role admin so the CHECK holds. A database without such rows is unaffected.
WITH ranked AS (
  SELECT "id",
         row_number() OVER (
           PARTITION BY "org_id"
           ORDER BY CASE "role" WHEN 'owner' THEN 0 WHEN 'admin' THEN 1
                                WHEN 'member' THEN 2 ELSE 3 END,
                    "joined_at", "id") AS rn
  FROM "org_members"
  WHERE "status" = 'active'
)
UPDATE "org_members" m SET "status" = 'removed'
FROM ranked r WHERE m."id" = r."id" AND r.rn > 1;
UPDATE "org_members" SET "role" = 'admin' WHERE "role" <> 'admin';

ALTER TABLE "org_members" DROP CONSTRAINT "org_members_role_check";
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_role_check"
  CHECK ("role" = 'admin');

CREATE UNIQUE INDEX "org_members_one_active_admin"
  ON "org_members"("org_id")
  WHERE "status" = 'active';

-- ---------------------------------------------------------------------------
-- 9) institutions: profile columns (Organisation flow, profile setup) and
--    the widened type list. Nothing sets verified yet.
-- ---------------------------------------------------------------------------
ALTER TABLE "institutions"
  ADD COLUMN "state"            varchar(100),
  ADD COLUMN "established_year" smallint,
  ADD COLUMN "accreditation"    varchar(100),
  ADD COLUMN "linkedin_url"     varchar(255),
  ADD COLUMN "contact_email"    varchar(150);

ALTER TABLE "institutions" ADD CONSTRAINT "institutions_type_check"
  CHECK ("type" IN ('college', 'university', 'polytechnic', 'school',
                    'training_institute', 'research_institute', 'other'));

-- ---------------------------------------------------------------------------
-- 10) institution_members: exactly ONE active admin per institution, with
--     designation. Same rule and index shape as org_members.
-- ---------------------------------------------------------------------------
ALTER TABLE "institution_members" ADD COLUMN "designation" varchar(100);

-- Same legacy conversion as org_members above.
WITH ranked AS (
  SELECT "id",
         row_number() OVER (
           PARTITION BY "institution_id"
           ORDER BY CASE "role" WHEN 'owner' THEN 0 WHEN 'admin' THEN 1
                                WHEN 'member' THEN 2 ELSE 3 END,
                    "joined_at", "id") AS rn
  FROM "institution_members"
  WHERE "status" = 'active'
)
UPDATE "institution_members" m SET "status" = 'removed'
FROM ranked r WHERE m."id" = r."id" AND r.rn > 1;
UPDATE "institution_members" SET "role" = 'admin' WHERE "role" <> 'admin';

ALTER TABLE "institution_members" DROP CONSTRAINT "institution_members_role_check";
ALTER TABLE "institution_members" ADD CONSTRAINT "institution_members_role_check"
  CHECK ("role" = 'admin');

CREATE UNIQUE INDEX "institution_members_one_active_admin"
  ON "institution_members"("institution_id")
  WHERE "status" = 'active';

-- ---------------------------------------------------------------------------
-- 11) institution_departments: departments the institution sets up in its
--     profile; students and staff link themselves against them later.
-- ---------------------------------------------------------------------------
CREATE TABLE "institution_departments" (
  "id"             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "institution_id" uuid NOT NULL,
  "code"           varchar(20)  NOT NULL,
  "name"           varchar(100) NOT NULL,
  CONSTRAINT "institution_departments_institution_id_fkey"
    FOREIGN KEY ("institution_id") REFERENCES "institutions"("institution_id")
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "institution_departments_institution_id_code_key"
    UNIQUE ("institution_id", "code")
);
CREATE INDEX "institution_departments_institution_id_idx"
  ON "institution_departments"("institution_id");

-- ---------------------------------------------------------------------------
-- 12) One email domain can belong to only one organisation OR institution:
--     each table gets a unique index on lower(domain) while not deleted
--     (organizations already has one). Postgres cannot enforce uniqueness
--     ACROSS two tables, so the registration services additionally check
--     the other table before insert (M2-5-02 / M2-4-06) - that is the
--     "service check" half of the rule.
-- ---------------------------------------------------------------------------
-- Legacy rows: when several live institutions share a domain, the oldest keeps
-- it and the others lose the domain (set to NULL) so the unique index can be
-- built; the platform admin re-assigns domains through the admin page.
WITH dup AS (
  SELECT "institution_id",
         row_number() OVER (PARTITION BY lower("domain")
                            ORDER BY "created_at", "institution_id") AS rn
  FROM "institutions"
  WHERE "deleted_at" IS NULL AND "domain" IS NOT NULL
)
UPDATE "institutions" i SET "domain" = NULL
FROM dup d WHERE i."institution_id" = d."institution_id" AND d.rn > 1;

DROP INDEX "institutions_domain_idx";
CREATE UNIQUE INDEX "institutions_domain_key"
  ON "institutions"(lower("domain"))
  WHERE "deleted_at" IS NULL;
