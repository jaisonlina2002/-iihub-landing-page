ALTER TABLE "sessions" DROP CONSTRAINT "sessions_user_id_fkey";
ALTER TABLE "users" DROP CONSTRAINT "users_institution_id_fkey";

DROP TABLE "institutions";

ALTER TABLE "users" DROP COLUMN "full_name";
ALTER TABLE "users" DROP COLUMN "auth_provider";
ALTER TABLE "users" DROP COLUMN "institution_id";
ALTER TABLE "users" DROP COLUMN "account_role";
ALTER TABLE "users" DROP COLUMN "verification_badge";
ALTER TABLE "users" DROP COLUMN "phone";
ALTER TABLE "users" DROP COLUMN "account_type";
ALTER TABLE "users" DROP COLUMN "oauth_sub";

-- ---------------------------------------------------------------------------
-- KNOWN DATA LOSS ON REVERT -- read before running this by hand.
--
-- This revert is lossy for three columns. That is deliberate and is the same
-- trade-off the schema already makes elsewhere, but it must stay documented or
-- it becomes a silent trap: `prisma migrate dev` runs down automatically when
-- it detects drift, so an unannounced reset looks like data corruption.
--
-- 1. account_role (persona) is DROPPED at line 9. On the next up leg it is
--    re-added with DEFAULT 'student', so a row that was 'researcher',
--    'mentor', 'institution', 'startup' or 'industrialist' silently becomes
--    'student'. Verified by round-trip test on 2026-10-05.
-- 2. account_type (permission tier) is DROPPED at line 12 and re-added with
--    DEFAULT 'individual', so 'org_member' and 'platform_admin' silently
--    become 'individual'.
-- 3. The baseline account_type column cannot be restored with its original
--    contents, because this migration replaced it (TEXT, undefined values)
--    with the permission-tier definition. It is re-created as '' below.
--
-- Why not carry the values across: the baseline schema has nowhere to put
-- them. account_role does not exist there, and stashing two values inside the
-- single TEXT account_type slot would need an ad-hoc encoding that the next
-- migration would have to decode again -- more fragile than an honest loss.
--
-- This is acceptable while Sprint 3 is in development because the normal
-- workflow is `prisma migrate reset`, which discards rows entirely and then
-- re-seeds. It would NOT be acceptable after production data lands.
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
  '', "account_state", "created_at", "updated_at"
FROM "users";

DROP TABLE "users";
ALTER TABLE "users_baseline" RENAME TO "users";
ALTER TABLE "users" RENAME CONSTRAINT "users_baseline_pkey" TO "users_pkey";
CREATE UNIQUE INDEX "users_email_key" ON "users" ("email");
-- ---------------------------------------------------------------------------

ALTER TABLE "sessions" ALTER COLUMN "user_id" TYPE TEXT USING "user_id"::text;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
