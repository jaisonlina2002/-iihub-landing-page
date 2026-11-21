-- Hand-run rollback for 20261006062909_create_admin_actions_table.
-- Prisma does NOT read this file; run it manually with psql when you need it:
--   docker exec -i iihub-postgres psql -U iihub -d iihub < down.sql
-- then mark the migration rolled back with `npx prisma migrate resolve --rolled-back <name>`.

DROP TRIGGER IF EXISTS "admin_actions_append_only" ON "admin_actions";

DROP TABLE IF EXISTS "admin_actions";

DROP FUNCTION IF EXISTS forbid_admin_action_mutation();
