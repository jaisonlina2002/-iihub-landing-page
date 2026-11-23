-- M2-6-16C: session end history (why sessions ended). Sessions live in Redis;
-- this table records each ended session with its reason for 90 days.

CREATE TABLE IF NOT EXISTS "user_sessions" (
  "id"            UUID        NOT NULL DEFAULT gen_random_uuid(),
  "user_id"       UUID        NOT NULL,
  "session_id"    UUID        NOT NULL,
  "device_hash"   VARCHAR(64),
  "started_at"    TIMESTAMPTZ NOT NULL,
  "last_seen_at"  TIMESTAMPTZ,
  "last_active_at" TIMESTAMPTZ,
  "ended_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  "end_reason"    VARCHAR(30) NOT NULL,

  CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_sessions_end_reason_check"
    CHECK ("end_reason" IN ('revoked', 'signed_out', 'evicted', 'idle_timeout', 'expired'))
);

CREATE INDEX IF NOT EXISTS "user_sessions_user_id_ended_at_idx"
  ON "user_sessions" ("user_id", "ended_at" DESC);

CREATE INDEX IF NOT EXISTS "user_sessions_ended_at_idx"
  ON "user_sessions" ("ended_at");
