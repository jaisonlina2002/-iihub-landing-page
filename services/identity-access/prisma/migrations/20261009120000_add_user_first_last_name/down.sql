-- Reverse of add_user_first_last_name: drop the derived columns, keep
-- full_name untouched.
ALTER TABLE "users" DROP COLUMN "last_name";
ALTER TABLE "users" DROP COLUMN "first_name";
