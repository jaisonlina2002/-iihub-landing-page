ALTER TABLE "sessions" DROP CONSTRAINT "sessions_user_id_fkey";
ALTER TABLE "users" DROP CONSTRAINT "users_institution_id_fkey";

DROP TABLE "institutions";

ALTER TABLE "users" DROP COLUMN "full_name";
ALTER TABLE "users" DROP COLUMN "auth_provider";
ALTER TABLE "users" DROP COLUMN "institution_id";
ALTER TABLE "users" DROP COLUMN "role";
ALTER TABLE "users" DROP COLUMN "verification_badge";
ALTER TABLE "users" DROP COLUMN "phone";
ALTER TABLE "users" DROP COLUMN "auth_role";
ALTER TABLE "users" DROP COLUMN "oauth_sub";

ALTER TABLE "users" ALTER COLUMN "account_state" DROP DEFAULT;
ALTER TABLE "users" ALTER COLUMN "account_state" TYPE TEXT USING "account_state"::text;
ALTER TABLE "users" RENAME COLUMN "account_state" TO "status";

ALTER TABLE "users" ADD COLUMN "account_type" TEXT NOT NULL;

ALTER TABLE "users" ALTER COLUMN "email" TYPE TEXT;
ALTER TABLE "users" ALTER COLUMN "password_hash" TYPE TEXT;
ALTER TABLE "users" ALTER COLUMN "password_hash" SET NOT NULL;
ALTER TABLE "users" ALTER COLUMN "user_id" TYPE TEXT USING "user_id"::text;
ALTER TABLE "users" RENAME COLUMN "user_id" TO "id";

ALTER TABLE "sessions" ALTER COLUMN "user_id" TYPE TEXT USING "user_id"::text;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
