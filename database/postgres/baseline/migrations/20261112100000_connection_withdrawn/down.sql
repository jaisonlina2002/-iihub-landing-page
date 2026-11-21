DELETE FROM "user_connections" WHERE "status" = 'withdrawn';
ALTER TABLE "user_connections" DROP CONSTRAINT "user_connections_status_check";
ALTER TABLE "user_connections" ADD CONSTRAINT "user_connections_status_check"
  CHECK ("status" IN ('pending', 'accepted', 'declined', 'blocked'));
