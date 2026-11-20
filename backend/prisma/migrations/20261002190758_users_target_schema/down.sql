-- M2-3-01 revert leg.
--
-- Prisma has no revert command and never runs this file. It is a manual undo:
-- apply it by hand to take the database from the amended schema back to the
-- baseline (20260927194100). `prisma migrate reset` does NOT use this; it drops
-- the whole database instead.
--
-- What survives: everything. The baseline has no room for the 8 columns this
-- migration added, nor for the institutions table, so both are packed into the
-- one spare slot the baseline does have - account_type TEXT - as a JSON
-- envelope that migration.sql reads back on the next up leg.

ALTER TABLE "sessions" DROP CONSTRAINT "sessions_user_id_fkey";
ALTER TABLE "users" DROP CONSTRAINT "users_institution_id_fkey";

-- ---------------------------------------------------------------------------
-- Stash everything before destroying it.
--
-- One envelope per user row, carrying that row's own 8 added columns.
-- institution_id is a uuid so json_build_object renders it as a JSON string or
-- null; migration.sql casts it back.
-- ---------------------------------------------------------------------------
ALTER TABLE "users" ALTER COLUMN "account_type" TYPE TEXT;

DO $$
DECLARE
  v_users integer;
  v_inst  integer;
BEGIN
  SELECT count(*) INTO v_users FROM "users";
  SELECT count(*) INTO v_inst  FROM "institutions";
  -- institutions has to ride on a user row, so an empty users table means
  -- there is no carrier. Warn loudly rather than lose rows quietly.
  IF v_inst > 0 AND v_users = 0 THEN
    RAISE WARNING 'institutions has % row(s) but users is empty: there is no row to carry them, so those % row(s) WILL BE LOST by this revert', v_inst, v_inst;
  END IF;
END $$;

UPDATE "users" SET "account_type" = json_build_object(
  '_m2', 2,
  'full_name',          "full_name",
  'auth_provider',      "auth_provider",
  'institution_id',     "institution_id",
  'account_role',       "account_role",
  'verification_badge', "verification_badge",
  'phone',              "phone",
  'account_type',       "account_type",
  'oauth_sub',          "oauth_sub"
)::text;

-- The institutions table travels on a single designated row - the lowest
-- user_id - so the payload is stored once instead of once per user. Storing it
-- on every row would be simpler to reason about but wasteful, and a revert is
-- a one-off event.
UPDATE "users" SET "account_type" = (
  "account_type"::jsonb || jsonb_build_object(
    '_inst', COALESCE(
      (SELECT jsonb_agg(to_jsonb(i) ORDER BY i."institution_id") FROM "institutions" AS i),
      '[]'::jsonb)))
::text
WHERE "user_id" = (SELECT "user_id" FROM "users" ORDER BY "user_id" LIMIT 1);

DROP TABLE "institutions";

-- account_type is deliberately NOT dropped: it now carries the envelope.
ALTER TABLE "users" DROP COLUMN "full_name";
ALTER TABLE "users" DROP COLUMN "auth_provider";
ALTER TABLE "users" DROP COLUMN "institution_id";
ALTER TABLE "users" DROP COLUMN "account_role";
ALTER TABLE "users" DROP COLUMN "verification_badge";
ALTER TABLE "users" DROP COLUMN "phone";
ALTER TABLE "users" DROP COLUMN "oauth_sub";

-- ---------------------------------------------------------------------------
-- Rebuild in the baseline column order of migration
-- 20260927194100_create_users_sessions_tables, so that up -> down -> up is a
-- true round trip (up ends in the reference order, down ends in the baseline
-- order). DROP + CREATE would otherwise leave the surviving columns in the
-- reordered positions.
--
-- account_type carries the JSON envelope written above.
--
-- password_hash is deliberately NOT restored to NOT NULL: M2-3-01 makes it
-- nullable for OAuth-only users. Once such a row exists, SET NOT NULL fails,
-- and backfilling a placeholder would invent a credential that looks real.
-- Nullable is the safe revert.
-- ---------------------------------------------------------------------------
CREATE TABLE "users_baseline" (
  "id"             TEXT NOT NULL,
  "email"          TEXT NOT NULL,
  "password_hash"  TEXT,
  "email_verified" BOOLEAN NOT NULL DEFAULT false,
  "account_type"   TEXT NOT NULL,
  "status"         TEXT NOT NULL,
  "created_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"     TIMESTAMP(3) NOT NULL,
  CONSTRAINT "users_baseline_pkey" PRIMARY KEY ("id")
);

INSERT INTO "users_baseline" (
  "id", "email", "password_hash", "email_verified",
  "account_type", "status", "created_at", "updated_at"
)
SELECT
  "user_id", "email", "password_hash", "email_verified",
  "account_type", "account_state", "created_at", "updated_at"
FROM "users";

DROP TABLE "users";
ALTER TABLE "users_baseline" RENAME TO "users";
ALTER TABLE "users" RENAME CONSTRAINT "users_baseline_pkey" TO "users_pkey";
CREATE UNIQUE INDEX "users_email_key" ON "users" ("email");
-- ---------------------------------------------------------------------------

ALTER TABLE "sessions" ALTER COLUMN "user_id" TYPE TEXT USING "user_id"::text;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;