-- A withdrawn connection request is kept (status 'withdrawn') instead of deleted,
-- so the sender can be held to a waiting period before asking the same person
-- again (WITHDRAW_COOLDOWN_DAYS in relationships.service.ts). The row is reused
-- by the next request between the two, as a declined one is.
ALTER TABLE "user_connections" DROP CONSTRAINT "user_connections_status_check";
ALTER TABLE "user_connections" ADD CONSTRAINT "user_connections_status_check"
  CHECK ("status" IN ('pending', 'accepted', 'declined', 'blocked', 'withdrawn'));
