-- M2-3-03 correction (2026-10-06).
--
-- The reference document IIHub_Database_Schema.xlsx (PostgreSQL sheet,
-- section 7.3.16.8) already defines an audit_log table. The admin_actions
-- table created earlier today duplicated it, so drop it and build audit_log
-- to the reference spec instead.
--
-- DROP TABLE is legitimate here: logAction() has zero production callers, so
-- the table holds no rows. (Note the append-only trigger blocks DELETE but
-- not DROP - row-level triggers do not fire on DDL.)

-- DropTrigger
DROP TRIGGER IF EXISTS "admin_actions_append_only" ON "admin_actions";

-- DropFunction
DROP FUNCTION IF EXISTS "forbid_admin_action_mutation"();

-- DropIndex
DROP INDEX IF EXISTS "admin_actions_target_id_created_at_idx";

-- DropForeignKey
ALTER TABLE "admin_actions" DROP CONSTRAINT IF EXISTS "admin_actions_actor_user_id_fkey";

-- DropTable
DROP TABLE IF EXISTS "admin_actions";

-- CreateTable - mirrors IIHub_Database_Schema.xlsx 7.3.16.8 exactly.
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "event_id" UUID NOT NULL,
    "timestamp" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "actor_id" UUID,
    "actor_type" VARCHAR(20) NOT NULL,
    "action" VARCHAR(100) NOT NULL,
    "entity_type" VARCHAR(50),
    "entity_id" UUID,
    "old_value" JSONB,
    "new_value" JSONB,
    "ip_address" VARCHAR(45),
    "user_agent" TEXT,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- Check constraint from the reference document:
-- actor_type VARCHAR(20) CHECK (user, admin, system)
ALTER TABLE "audit_log"
    ADD CONSTRAINT "audit_log_actor_type_check"
    CHECK ("actor_type" IN ('user', 'admin', 'system'));

-- CreateIndex
CREATE INDEX "audit_log_entity_id_timestamp_idx" ON "audit_log"("entity_id", "timestamp");

-- AddForeignKey
ALTER TABLE "audit_log"
    ADD CONSTRAINT "audit_log_actor_id_fkey"
    FOREIGN KEY ("actor_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Append-only guard.
-- Prisma generates `update`/`delete` on every model, so "no update path and no
-- delete path" cannot be expressed in schema.prisma. Enforce it in the database
-- instead, so the invariant holds for any caller - Prisma, raw SQL, psql.
-- Row-level BEFORE trigger: INSERT still works, UPDATE/DELETE raise.
-- Postgres normalises `BEFORE UPDATE OR DELETE` to `BEFORE DELETE OR UPDATE`.
CREATE OR REPLACE FUNCTION forbid_audit_log_mutation() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'audit_log is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_append_only
    BEFORE UPDATE OR DELETE ON "audit_log"
    FOR EACH ROW EXECUTE FUNCTION forbid_audit_log_mutation();

-- Note: a row-level trigger does not fire on TRUNCATE, so tests can still
-- truncate between runs to get a clean 3-row assertion.
