-- Widen the Sprint 3 enum-like CHECKs so Sprint 4 can start clean
-- (M2-3-12 gate follow-up, 2026-10-10):
--   account_type   + org_member   - institution/company members (approval flow)
--   auth_provider  + github       - OAuth providers beyond Google
--   account_state  + rejected     - administrator rejects an application

ALTER TABLE "users" DROP CONSTRAINT "users_account_type_check";
ALTER TABLE "users" ADD CONSTRAINT "users_account_type_check"
CHECK ("account_type" IN ('individual', 'org_member', 'platform_admin'));

ALTER TABLE "users" DROP CONSTRAINT "users_auth_provider_check";
ALTER TABLE "users" ADD CONSTRAINT "users_auth_provider_check"
CHECK ("auth_provider" IN ('email', 'google', 'github'));

ALTER TABLE "users" DROP CONSTRAINT "users_account_state_check";
ALTER TABLE "users" ADD CONSTRAINT "users_account_state_check"
CHECK ("account_state" IN (
  'pending_verification',
  'pending_approval',
  'active',
  'suspended',
  'deactivated',
  'rejected'
));
