-- Date of birth (private), the author's choice about alert matching, and the
-- 'deleted' account state used when a person erases their account.

ALTER TABLE "users"
    ADD COLUMN "date_of_birth" DATE,
    ADD COLUMN "allow_alert_matching" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "users" ADD CONSTRAINT "users_date_of_birth_check"
    CHECK ("date_of_birth" IS NULL OR ("date_of_birth" >= DATE '1900-01-01' AND "date_of_birth" <= CURRENT_DATE));

ALTER TABLE "users" DROP CONSTRAINT "users_account_state_check";
ALTER TABLE "users" ADD CONSTRAINT "users_account_state_check"
    CHECK ("account_state" IN (
        'pending_verification',
        'pending_approval',
        'active',
        'suspended',
        'deactivated',
        'rejected',
        'deleted'
    ));
