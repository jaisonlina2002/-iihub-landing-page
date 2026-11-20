-- Hand-run rollback for 20261006172500_align_audit_log_to_reference_schema.
-- Reverses the correction: drops audit_log and restores the previous
-- admin_actions table exactly as 20261006062909 created it.
-- Only run this deliberately - it re-introduces the duplicated table.

DROP TRIGGER IF EXISTS "audit_log_append_only" ON "audit_log";
DROP FUNCTION IF EXISTS "forbid_audit_log_mutation"();
DROP INDEX IF EXISTS "audit_log_entity_id_timestamp_idx";
ALTER TABLE "audit_log" DROP CONSTRAINT IF EXISTS "audit_log_actor_id_fkey";
ALTER TABLE "audit_log" DROP CONSTRAINT IF EXISTS "audit_log_actor_type_check";
DROP TABLE IF EXISTS "audit_log";

CREATE TABLE "admin_actions" (
    "id" TEXT NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "action" VARCHAR(20) NOT NULL,
    "target_type" VARCHAR(30) NOT NULL,
    "target_id" UUID NOT NULL,
    "old_value" JSONB,
    "new_value" JSONB,
    "ip" VARCHAR(45),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_actions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "admin_actions_target_id_created_at_idx" ON "admin_actions"("target_id", "created_at");

ALTER TABLE "admin_actions" ADD CONSTRAINT "admin_actions_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION forbid_admin_action_mutation() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'admin_actions is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER admin_actions_append_only
    BEFORE UPDATE OR DELETE ON "admin_actions"
    FOR EACH ROW EXECUTE FUNCTION forbid_admin_action_mutation();
