-- "What happened on my account" filters audit_log by actor_id and orders by
-- timestamp. The table only had (entity_id, timestamp) and (session_id,
-- timestamp), so that read was a sequential scan over a table that grows by
-- one row per token refresh per active session - roughly 1-2 million rows a
-- day at 100k users, and the largest object in the database within a year.
--
-- Column order matches the query: equality first, then the sort key descending.
CREATE INDEX IF NOT EXISTS "audit_log_actor_idx"
  ON "audit_log" ("actor_id", "timestamp" DESC);

-- Same caveat as the feed index: a plain CREATE INDEX blocks writes while it
-- builds. Instant at today's size; on a multi-million-row table run
-- CREATE INDEX CONCURRENTLY outside the migration instead.
