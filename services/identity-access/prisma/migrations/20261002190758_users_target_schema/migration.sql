ALTER TABLE "sessions" DROP CONSTRAINT "sessions_user_id_fkey";

ALTER TABLE "users" RENAME COLUMN "id" TO "user_id";
ALTER TABLE "users" RENAME COLUMN "status" TO "account_state";

ALTER TABLE "users" ALTER COLUMN "user_id" TYPE uuid USING "user_id"::uuid;
ALTER TABLE "users" ALTER COLUMN "email" TYPE VARCHAR(150);
ALTER TABLE "users" ALTER COLUMN "password_hash" TYPE VARCHAR(255);
ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL;
ALTER TABLE "users" ALTER COLUMN "account_state" TYPE VARCHAR(20);
ALTER TABLE "users" ALTER COLUMN "account_state" SET DEFAULT 'pending_verification';

-- full_name / account_role are NOT NULL in the TARGET schema but must survive
-- being added to a table that already holds legacy rows (ADD COLUMN ... NOT NULL
-- fails without a default). DEFAULT gets the column in; DROP DEFAULT restores
-- the TARGET shape (NOT NULL, no default) so the resulting schema matches
-- IIHub_Database_Schema.xlsx as amended on 2026-10-05.
ALTER TABLE "users" ADD COLUMN "full_name" VARCHAR(150) NOT NULL DEFAULT '';
ALTER TABLE "users" ALTER COLUMN "full_name" DROP DEFAULT;
ALTER TABLE "users" ADD COLUMN "auth_provider" VARCHAR(20) NOT NULL DEFAULT 'email';
ALTER TABLE "users" ADD COLUMN "institution_id" uuid;
ALTER TABLE "users" ADD COLUMN "verification_badge" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "phone" VARCHAR(15);
ALTER TABLE "users" ADD COLUMN "oauth_sub" VARCHAR(191);

-- ---------------------------------------------------------------------------
-- account_role (persona) and account_type (permission tier)
--
-- account_role is new and has no baseline counterpart. account_type DOES: the
-- baseline migration 20260927194100 created a TEXT column of that name holding
-- undefined values. It is reused rather than shadowed, because the TARGET
-- account_type replaces it with a different meaning.
--
-- The rename out of the way is what makes the revert lossless. down.sql has no
-- place to keep two columns, so it packs them into the baseline account_type
-- slot as 'persona|tier' before dropping them. Renaming first means that slot
-- is still available here, and the packed value can be unpacked into both real
-- columns. A true baseline carries no '|', so the guard below matches nothing
-- and both columns simply take their documented defaults.
--
-- The legacy TEXT values are not restorable: nothing recorded what they meant,
-- and the packed form overwrites them. Only the shape and NOT NULL are honoured.
-- ---------------------------------------------------------------------------
ALTER TABLE "users" RENAME COLUMN "account_type" TO "_m2_persona_tier";
ALTER TABLE "users" ADD COLUMN "account_role" VARCHAR(20) NOT NULL DEFAULT 'student';
ALTER TABLE "users" ADD COLUMN "account_type" VARCHAR(20) NOT NULL DEFAULT 'individual';
-- The regex guard matters: without it, a pack holding more than one '|'
-- would be silently split wrong and the tail discarded. Anything that is not
-- exactly '<word>|<word>' is treated as legacy data and keeps the defaults,
-- which is the safe outcome because a bad guess corrupts two columns at once.
UPDATE "users" SET
  "account_role" = split_part("_m2_persona_tier", '|', 1),
  "account_type" = COALESCE(NULLIF(split_part("_m2_persona_tier", '|', 2), ''), 'individual')
 WHERE "_m2_persona_tier" ~ '^[a-z_]+\|[a-z_]+$';
ALTER TABLE "users" ALTER COLUMN "account_role" DROP DEFAULT;
ALTER TABLE "users" DROP COLUMN "_m2_persona_tier";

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
-- They are unrelated to the dropped baseline account_type, which is re-created
-- above with the permission-tier definition instead of being restored.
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

CREATE TABLE "institutions" (
  "institution_id" uuid NOT NULL,
  "name" VARCHAR(200) NOT NULL,
  "type" VARCHAR(30) NOT NULL,
  "verification_status" VARCHAR(20) NOT NULL DEFAULT 'pending',
  "city" VARCHAR(100),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "institutions_pkey" PRIMARY KEY ("institution_id")
);

ALTER TABLE "users" ADD CONSTRAINT "users_institution_id_fkey"
  FOREIGN KEY ("institution_id") REFERENCES "institutions"("institution_id")
  ON DELETE SET NULL ON UPDATE CASCADE;
