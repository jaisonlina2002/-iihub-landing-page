ALTER TABLE "sessions" DROP CONSTRAINT "sessions_user_id_fkey";
ALTER TABLE "users" DROP CONSTRAINT "users_institution_id_fkey";

DROP TABLE "institutions";

-- ---------------------------------------------------------------------------
-- Preserve account_role (persona) and account_type (permission tier) across
-- the revert.
--
-- The baseline schema has no account_role column and only ONE account_type
-- slot, so two values have to share it. Pack them as 'persona|tier' before
-- dropping them: widen to TEXT to make room, stash both, then drop. The next
-- up leg splits them back apart (see migration.sql). Verified lossless by a
-- scratch-database round trip on 2026-10-05.
--
-- Not preserved: the ORIGINAL baseline account_type contents. Those held
-- undefined TEXT values and the packed form overwrites them, so the reverted
-- column carries 'persona|tier' rather than its pre-migration value. Nothing
-- recorded what the legacy values meant, so they cannot be recovered.
-- ---------------------------------------------------------------------------
ALTER TABLE "users" ALTER COLUMN "account_type" TYPE TEXT;
UPDATE "users" SET "account_type" = "account_role" || '|' || "account_type";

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
-- account_type carries the 'persona|tier' pack written above, not ''.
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
