-- One-time reset (17 Nov 2026): clear every active withdrawal cooldown so the
-- shortened 7-day rule (WITHDRAW_COOLDOWN_DAYS in relationships.service.ts)
-- applies from a clean slate.
--
-- The cooldown is not stored as a timer: relationships.service.ts computes it as
-- updated_at + WITHDRAW_COOLDOWN_DAYS on rows whose status is 'withdrawn'. Age
-- those rows by more than the new window so the computed "retry after" is
-- already in the past and the sender may invite the same person again now.
--
-- The rows themselves are kept (the audit trail and the unique pair index stay
-- intact); the next request reuses the row and resets its timestamps as usual.
-- Declined-request cooldowns (30 days) are a separate policy and are untouched.
UPDATE "user_connections"
SET "updated_at" = NOW() - INTERVAL '8 days'
WHERE "status" = 'withdrawn';
