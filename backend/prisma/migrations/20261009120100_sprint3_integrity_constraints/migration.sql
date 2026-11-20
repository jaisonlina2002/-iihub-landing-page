-- Sprint 3 integrity constraints (M2-3-03 follow-ups, 2026-10-09).
--
-- IMPORTANT: UNIQUE(phone) fails if duplicate numbers exist. Run the test-data
-- cleanup (DELETE audit_log rows for *@iihub.test actors, then those users)
-- on the target database BEFORE this migration. CI's throwaway database has
-- no rows, so migrate:deploy runs clean there.

-- 1. One account per mobile number. Multiple NULLs remain allowed.
ALTER TABLE "users" ADD CONSTRAINT "users_phone_key" UNIQUE ("phone");

-- 2. Time-zone aware timestamps: stored in UTC by Postgres, rendered in the
--    app. TIMESTAMP(3) without a zone silently assumed the session timezone.
ALTER TABLE "users"
  ALTER COLUMN "created_at" TYPE timestamptz,
  ALTER COLUMN "updated_at" TYPE timestamptz;
ALTER TABLE "institutions"
  ALTER COLUMN "created_at" TYPE timestamptz;

-- 3. Enum-like columns guarded by CHECK constraints, so an invalid value
--    fails in the database no matter which code path writes it.
--    account_role mirrors ACCOUNT_ROLES in registration.constants.ts and the
--    Master doc 6.2 persona list (updated 2026-10-09 - the old doc list
--    "institution / startup / industrialist" was never in the code).
ALTER TABLE "users" ADD CONSTRAINT "users_auth_provider_check"
  CHECK ("auth_provider" IN ('email', 'google'));
ALTER TABLE "users" ADD CONSTRAINT "users_account_role_check"
  CHECK ("account_role" IN (
    'student', 'researcher', 'employee', 'mentor', 'freelancer',
    'college_admin', 'corporate_admin'
  ));
-- account_state = code states (registration.constants.ts) UNION the states
-- documented in IIHub_Database_Schema.xlsx (active / suspended / deactivated).
ALTER TABLE "users" ADD CONSTRAINT "users_account_state_check"
  CHECK ("account_state" IN (
    'pending_verification', 'pending_approval', 'active',
    'suspended', 'deactivated'
  ));
-- account_type is the permission tier. 'individual' is the only value in use
-- today; 'platform_admin' is the reserved admin tier - confirm with the team
-- before granting it (decision recorded in docs/ms02/sprint-3.md).
ALTER TABLE "users" ADD CONSTRAINT "users_account_type_check"
  CHECK ("account_type" IN ('individual', 'platform_admin'));

-- 4. Sessions have lived in Redis since M2-3-01 (session:{user_id}, see the
--    Master doc Redis sheet). The Postgres table has zero rows, no code path
--    reads it, and no other table references it - drop it.
DROP TABLE "sessions";
