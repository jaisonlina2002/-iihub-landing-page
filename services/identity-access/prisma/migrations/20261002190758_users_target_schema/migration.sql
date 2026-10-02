ALTER TABLE "sessions" DROP CONSTRAINT "sessions_user_id_fkey";

ALTER TABLE "users" RENAME COLUMN "id" TO "user_id";
ALTER TABLE "users" RENAME COLUMN "status" TO "account_state";

ALTER TABLE "users" ALTER COLUMN "user_id" TYPE uuid USING "user_id"::uuid;
ALTER TABLE "users" ALTER COLUMN "email" TYPE VARCHAR(150);
ALTER TABLE "users" ALTER COLUMN "password_hash" TYPE VARCHAR(255);
ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL;
ALTER TABLE "users" ALTER COLUMN "account_state" TYPE VARCHAR(20);
ALTER TABLE "users" ALTER COLUMN "account_state" SET DEFAULT 'pending_verification';

ALTER TABLE "users" ADD COLUMN "full_name" VARCHAR(150) NOT NULL;
ALTER TABLE "users" ADD COLUMN "auth_provider" VARCHAR(20) NOT NULL DEFAULT 'email';
ALTER TABLE "users" ADD COLUMN "institution_id" uuid;
ALTER TABLE "users" ADD COLUMN "role" VARCHAR(20) NOT NULL;
ALTER TABLE "users" ADD COLUMN "verification_badge" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "phone" VARCHAR(15);
ALTER TABLE "users" ADD COLUMN "auth_role" VARCHAR(20) NOT NULL DEFAULT 'individual';
ALTER TABLE "users" ADD COLUMN "oauth_sub" VARCHAR(191);

ALTER TABLE "users" DROP COLUMN "account_type";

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
