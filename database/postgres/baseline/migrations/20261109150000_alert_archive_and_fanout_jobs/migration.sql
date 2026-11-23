-- Sprint 6 10/10: alert archive (keep match history), resumable fan-out, and
-- the durable org-follower fan-out job. All additive; safe to re-run where noted.

-- B.2: a deleted alert is archived, not destroyed, so its match history remains
-- visible. Account erasure still hard-deletes the row (and cascades matches).
ALTER TABLE notification_rules ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- List/count queries filter WHERE user_id=? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC.
CREATE INDEX IF NOT EXISTS notification_rules_user_active_idx
  ON notification_rules (user_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL;

-- Retention for archived alerts: matches are kept 60 days (same as notifications).
-- The archived rule row itself can outlive its matches until account erasure;
-- a sweep removes archived rules whose matches are all gone and that are old.
CREATE INDEX IF NOT EXISTS notification_rules_deleted_at_idx
  ON notification_rules (deleted_at)
  WHERE deleted_at IS NOT NULL;

-- B.1: resumable alert matching. A worker advances the anchor cursor across
-- runs so a large rule set is processed in chunks, never blocking a request.
ALTER TABLE alert_match_jobs ADD COLUMN IF NOT EXISTS cursor UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000';
ALTER TABLE alert_match_jobs ADD COLUMN IF NOT EXISTS recorded INT NOT NULL DEFAULT 0;
-- A configurable per-post safety ceiling is stored on the job so it is logged
-- and auditable; 0 means "use the configured default".
ALTER TABLE alert_match_jobs ADD COLUMN IF NOT EXISTS ceiling INT NOT NULL DEFAULT 0;

-- Claim index: pending jobs due now, oldest first.
CREATE INDEX IF NOT EXISTS alert_match_jobs_claim_idx
  ON alert_match_jobs (status, next_attempt_at)
  WHERE status = 'pending';

-- B.1: durable, chunked, resumable org-follower fan-out (replaces the in-process
-- 5000 cap). One job per published org post; progress is the last follower id
-- processed. Idempotent per (follower, post) via the notification event id.
CREATE TABLE IF NOT EXISTS org_fanout_jobs (
  post_id         UUID        PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
  org_id          UUID        NOT NULL,
  author_id       UUID        NOT NULL,
  status          VARCHAR(10) NOT NULL DEFAULT 'pending', -- pending | done | failed
  attempts        SMALLINT    NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cursor          UUID        NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  written         INT         NOT NULL DEFAULT 0,
  ceiling         INT         NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT org_fanout_jobs_status_check CHECK (status IN ('pending', 'done', 'failed'))
);

CREATE INDEX IF NOT EXISTS org_fanout_jobs_claim_idx
  ON org_fanout_jobs (status, next_attempt_at)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS org_fanout_jobs_org_idx ON org_fanout_jobs (org_id);

-- alert_matches need indexes for history (user, matched_at) and for the digest
-- "owed" query (emailed_at/outbox_id/matched_at) at scale. The unique
-- (rule_id, post_id) already exists; add access paths measured in A.2.
CREATE INDEX IF NOT EXISTS alert_matches_user_matched_idx
  ON alert_matches (user_id, matched_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS alert_matches_owed_idx
  ON alert_matches (user_id, matched_at DESC)
  WHERE emailed_at IS NULL AND outbox_id IS NULL;
CREATE INDEX IF NOT EXISTS alert_matches_post_idx ON alert_matches (post_id);
CREATE INDEX IF NOT EXISTS alert_matches_rule_idx ON alert_matches (rule_id);

-- email_outbox claim path
CREATE INDEX IF NOT EXISTS email_outbox_claim_idx
  ON email_outbox (status, next_attempt_at)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS email_outbox_created_idx ON email_outbox (created_at);

-- org_follows fan-out scan: (org_id, id) for keyset cursor
CREATE INDEX IF NOT EXISTS org_follows_org_id_id_idx ON org_follows (org_id, id);
