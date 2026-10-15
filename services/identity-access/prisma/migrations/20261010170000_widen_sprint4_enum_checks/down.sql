-- Back to the Sprint 3 CHECK sets (2026-10-10 state before the Sprint 4
-- widening). Rows using the removed values must be fixed first.

ALTER TABLE "users" DROP CONSTRAINT "users_account_state_check";
ALTER TABLE "users" ADD CONSTRAINT "users_account_state_check"
CHECK ("account_state" IN (
  'pending_verification',
  'pending_approval',
  'active',
  'suspended',
  'deactivated'
));

ALTER TABLE "users" DROP CONSTRAINT "users_auth_provider_check";
ALTER TABLE "users" ADD CONSTRAINT "users_auth_provider_check"
CHECK ("auth_provider" IN ('email', 'google'));

ALTER TABLE "users" DROP CONSTRAINT "users_account_type_check";
ALTER TABLE "users" ADD CONSTRAINT "users_account_type_check"
CHECK ("account_type" IN ('individual', 'platform_admin'));
