-- Reverse order. Recreates sessions exactly as it exists before this
-- migration (verified against information_schema/pg_constraint 2026-10-09).
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sessions_token_key" ON "sessions"("token");
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("user_id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "users" DROP CONSTRAINT "users_auth_provider_check";
ALTER TABLE "users" DROP CONSTRAINT "users_account_role_check";
ALTER TABLE "users" DROP CONSTRAINT "users_account_state_check";
ALTER TABLE "users" DROP CONSTRAINT "users_account_type_check";

ALTER TABLE "users"
  ALTER COLUMN "created_at" TYPE TIMESTAMP(3),
  ALTER COLUMN "updated_at" TYPE TIMESTAMP(3);
ALTER TABLE "institutions"
  ALTER COLUMN "created_at" TYPE TIMESTAMP(3);

ALTER TABLE "users" DROP CONSTRAINT "users_phone_key";
