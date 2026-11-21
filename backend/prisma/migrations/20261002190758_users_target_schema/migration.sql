-- M2-3-01 users target schema.
--
-- Forward leg. The matching down.sql stashes everything this migration adds
-- into the baseline account_type slot as a JSON envelope, so this leg has to be
-- able to read that envelope back. See the "recover the stash" section below.

ALTER TABLE "sessions" DROP CONSTRAINT "sessions_user_id_fkey";

ALTER TABLE "users" RENAME COLUMN "id" TO "user_id";
ALTER TABLE "users" RENAME COLUMN "status" TO "account_state";

ALTER TABLE "users" ALTER COLUMN "user_id" TYPE uuid USING "user_id"::uuid;
ALTER TABLE "users" ALTER COLUMN "email" TYPE VARCHAR(150);
ALTER TABLE "users" ALTER COLUMN "password_hash" TYPE VARCHAR(255);
ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL;
ALTER TABLE "users" ALTER COLUMN "account_state" TYPE VARCHAR(20);
ALTER TABLE "users" ALTER COLUMN "account_state" SET DEFAULT 'pending_verification';

-- ---------------------------------------------------------------------------
-- Recover the stash written by down.sql.
--
-- The baseline (20260927194100) owns exactly one spare slot: account_type TEXT,
-- which held undefined values. down.sql fills it with a JSON envelope
-- per row:
--
--   {"_m2":2,"full_name":...,"auth_provider":...,"institution_id":...,
--    "account_role":...,"verification_badge":...,"phone":...,
--    "account_type":...,"oauth_sub":...}
--
-- plus an "_inst" key holding the whole institutions table as a JSON array on
-- one designated row, so the rows of that table survive too.
--
-- A genuine baseline row holds legacy free text, not JSON. Casting that to
-- jsonb would abort the whole statement, so the column is first flagged per row
-- and only flagged rows are converted. Unflagged rows become NULL and later
-- take the documented defaults.
-- ---------------------------------------------------------------------------
ALTER TABLE "users" ADD COLUMN "_m2_stash_ok" BOOLEAN NOT NULL DEFAULT false;
UPDATE "users" SET "_m2_stash_ok" = ("account_type" ~ '^\s*\{\s*"_m2"\s*:');
-- NOT NULL has to go first: a legacy row becomes NULL in the conversion below,
-- and PostgreSQL rejects a type change that would introduce nulls. The baseline
-- constraint is not lost - the real account_type is re-added NOT NULL further
-- down, and this column is dropped at the end of the recovery section.
ALTER TABLE "users" ALTER COLUMN "account_type" DROP NOT NULL;
ALTER TABLE "users" ALTER COLUMN "account_type" TYPE jsonb
  USING CASE WHEN "_m2_stash_ok" THEN "account_type"::jsonb ELSE NULL END;
ALTER TABLE "users" RENAME COLUMN "account_type" TO "_m2_stash";

-- full_name / account_role are NOT NULL in the TARGET schema but must survive
-- being added to a table that already holds legacy rows (ADD COLUMN ... NOT NULL
-- fails without a default). DEFAULT gets the column in; DROP DEFAULT restores
-- the TARGET shape (NOT NULL, no default) so the resulting schema matches
-- IIHub_Database_Schema.xlsx as amended on 2026-10-05.
ALTER TABLE "users" ADD COLUMN "full_name" VARCHAR(150) NOT NULL DEFAULT '';
ALTER TABLE "users" ALTER COLUMN "full_name" DROP DEFAULT;
ALTER TABLE "users" ADD COLUMN "auth_provider" VARCHAR(20) NOT NULL DEFAULT 'email';
ALTER TABLE "users" ADD COLUMN "institution_id" uuid;
ALTER TABLE "users" ADD COLUMN "account_role" VARCHAR(20) NOT NULL DEFAULT 'student';
ALTER TABLE "users" ADD COLUMN "verification_badge" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "phone" VARCHAR(15);
ALTER TABLE "users" ADD COLUMN "oauth_sub" VARCHAR(191);
ALTER TABLE "users" ADD COLUMN "account_type" VARCHAR(20) NOT NULL DEFAULT 'individual';
ALTER TABLE "users" ALTER COLUMN "account_role" DROP DEFAULT;

-- Put the stashed values back. COALESCE keeps the default for any key the
-- envelope does not carry, and the WHERE limits the write to genuine stash
-- rows, so a legacy row is never touched. jsonb 'null' comes back through
-- ->>  as SQL NULL, which is what restores a genuinely absent value.
UPDATE "users" SET
  "full_name"          = COALESCE(_m2."_st"->>'full_name',          "full_name"),
  "auth_provider"      = COALESCE(_m2."_st"->>'auth_provider',      "auth_provider"),
  "institution_id"     = NULLIF(_m2."_st"->>'institution_id', '')::uuid,
  "account_role"       = COALESCE(_m2."_st"->>'account_role',       "account_role"),
  "verification_badge" = COALESCE((_m2."_st"->>'verification_badge')::boolean, "verification_badge"),
  "phone"              = NULLIF(_m2."_st"->>'phone', ''),
  "account_type"       = COALESCE(_m2."_st"->>'account_type',       "account_type"),
  "oauth_sub"          = NULLIF(_m2."_st"->>'oauth_sub', '')
FROM (SELECT "user_id", "_m2_stash" AS "_st" FROM "users") AS _m2
WHERE _m2."user_id" = "users"."user_id" AND "users"."_m2_stash_ok";

-- ---------------------------------------------------------------------------
-- institutions
--
-- Created before the users rebuild so the stashed rows can be put back while
-- the envelope is still on the table, and before the users FK is added so the
-- restored institution_id values have something to point at.
--
-- ON CONFLICT DO NOTHING because the envelope may be carried by more than one
-- row if the revert was interrupted; DISTINCT ON collapses that to one copy.
-- ---------------------------------------------------------------------------
CREATE TABLE "institutions" (
  "institution_id" uuid NOT NULL,
  "name" VARCHAR(200) NOT NULL,
  "type" VARCHAR(30) NOT NULL,
  "verification_status" VARCHAR(20) NOT NULL DEFAULT 'pending',
  "city" VARCHAR(100),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "institutions_pkey" PRIMARY KEY ("institution_id")
);

INSERT INTO "institutions" (
  "institution_id", "name", "type", "verification_status", "city", "created_at"
)
SELECT DISTINCT ON (i->>'institution_id')
  (i->>'institution_id')::uuid, i->>'name', i->>'type',
  i->>'verification_status', i->>'city', (i->>'created_at')::timestamp
FROM (
  SELECT jsonb_array_elements(_m2."_m2_stash"->'_inst') AS i
  FROM "users" AS _m2
  WHERE _m2."_m2_stash_ok" AND _m2."_m2_stash" ? '_inst'
) AS z
WHERE i->>'institution_id' IS NOT NULL
ORDER BY i->>'institution_id'
ON CONFLICT ("institution_id") DO NOTHING;

-- The envelope has served its purpose; both helper columns go before the
-- rebuild, because that rebuild drops and recreates `users`.
ALTER TABLE "users" DROP COLUMN "_m2_stash_ok";
ALTER TABLE "users" DROP COLUMN "_m2_stash";

-- ---------------------------------------------------------------------------
-- Reorder columns to the reference order.
--
-- ALTER TABLE can only append columns, never move them, so the statements
-- above leave pre-existing columns in their baseline positions. Rebuild the
-- table so `SELECT * FROM users` returns the 15 columns exactly in the order
-- listed by IIHub_Database_Schema.xlsx and by the M2-3-01 DONE WHEN clause:
--   user_id, full_name, email, auth_provider, password_hash, institution_id,
--   account_role, verification_badge, account_state, created_at, updated_at,
--   phone, email_verified, account_type, oauth_sub
--
-- The two name changes from the 2026-10-05 amendment are applied here:
--   role     -> account_role   (persona)
--   auth_role -> account_type  (permission tier)
-- They are unrelated to the baseline account_type, which is re-created above
-- with the permission-tier definition.
--
-- No rows are lost and no constraints are orphaned: sessions_user_id_fkey was
-- dropped on line 1 and users_institution_id_fkey is added at the end of this
-- migration, so `users` has no dependent foreign keys at this point.
-- ---------------------------------------------------------------------------
CREATE TABLE "users_reordered" (
  "user_id"            uuid         NOT NULL,
  "full_name"          VARCHAR(150) NOT NULL,
  "email"              VARCHAR(150) NOT NULL,
  "auth_provider"      VARCHAR(20)  NOT NULL DEFAULT 'email',
  "password_hash"      VARCHAR(255),
  "institution_id"     uuid,
  "account_role"       VARCHAR(20)  NOT NULL,
  "verification_badge" BOOLEAN      NOT NULL DEFAULT false,
  "account_state"      VARCHAR(20)  NOT NULL DEFAULT 'pending_verification',
  "created_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"         TIMESTAMP(3) NOT NULL,
  "phone"              VARCHAR(15),
  "email_verified"     BOOLEAN      NOT NULL DEFAULT false,
  "account_type"       VARCHAR(20)  NOT NULL DEFAULT 'individual',
  "oauth_sub"          VARCHAR(191),
  CONSTRAINT "users_reordered_pkey" PRIMARY KEY ("user_id")
);

INSERT INTO "users_reordered" (
  "user_id", "full_name", "email", "auth_provider", "password_hash",
  "institution_id", "account_role", "verification_badge", "account_state",
  "created_at", "updated_at", "phone", "email_verified", "account_type", "oauth_sub"
)
SELECT
  "user_id", "full_name", "email", "auth_provider", "password_hash",
  "institution_id", "account_role", "verification_badge", "account_state",
  "created_at", "updated_at", "phone", "email_verified", "account_type", "oauth_sub"
FROM "users";

DROP TABLE "users";
ALTER TABLE "users_reordered" RENAME TO "users";
ALTER TABLE "users" RENAME CONSTRAINT "users_reordered_pkey" TO "users_pkey";
CREATE UNIQUE INDEX "users_email_key" ON "users" ("email");
-- ---------------------------------------------------------------------------

ALTER TABLE "sessions" ALTER COLUMN "user_id" TYPE uuid USING "user_id"::uuid;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "users" ADD CONSTRAINT "users_institution_id_fkey"
  FOREIGN KEY ("institution_id") REFERENCES "institutions"("institution_id")
  ON DELETE SET NULL ON UPDATE CASCADE;