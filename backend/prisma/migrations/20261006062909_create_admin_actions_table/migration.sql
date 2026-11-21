-- CreateTable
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

-- CreateIndex
CREATE INDEX "admin_actions_target_id_created_at_idx" ON "admin_actions"("target_id", "created_at");

-- AddForeignKey
ALTER TABLE "admin_actions" ADD CONSTRAINT "admin_actions_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Append-only guard.
-- Prisma generates `update`/`delete` on every model, so "no update path and no
-- delete path" cannot be expressed in schema.prisma. Enforce it in the database
-- instead, so the invariant holds for any caller - Prisma, raw SQL, psql.
-- Row-level BEFORE trigger: INSERT still works, UPDATE/DELETE raise.
CREATE OR REPLACE FUNCTION forbid_admin_action_mutation() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'admin_actions is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER admin_actions_append_only
    BEFORE UPDATE OR DELETE ON "admin_actions"
    FOR EACH ROW EXECUTE FUNCTION forbid_admin_action_mutation();

-- Note: a row-level trigger does not fire on TRUNCATE, so tests can still
-- truncate between runs to get a clean 3-row assertion.
