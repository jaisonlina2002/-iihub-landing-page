-- Applicant counters for organisation dashboards and the feed's post insights
-- (AGENTS.md rule 3: no count(*) on a hot path). Same pattern as the
-- engagement counters (account_stats migration): kept by a trigger in the same
-- transaction as the application, backfilled once, and announced on the
-- account_stats_changed channel so open dashboards refresh live.
--
--   post_stats.applications             active applications on the post
--   account_stats.applications          active applications on the account's posts
--   account_stats.applications_pending  of those, still 'submitted' (to review)
--   account_daily_stats.applications    NEW applications that day (IST)
--
-- "Active" = not withdrawn. Unlike engagement, applications keep counting
-- after their post is deleted: people did apply and are owed an answer, and
-- this keeps the counters independent of the post soft-delete trigger.
-- ---------------------------------------------------------------------------

ALTER TABLE "post_stats" ADD COLUMN "applications" integer NOT NULL DEFAULT 0;
ALTER TABLE "account_stats"
  ADD COLUMN "applications"         integer NOT NULL DEFAULT 0,
  ADD COLUMN "applications_pending" integer NOT NULL DEFAULT 0;
ALTER TABLE "account_daily_stats" ADD COLUMN "applications" integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION stats_applications_add(
  p_post uuid, d_total integer, d_pending integer, p_daily boolean
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  p record;
BEGIN
  SELECT account_type, account_id INTO p FROM posts WHERE id = p_post;
  IF NOT FOUND THEN RETURN; END IF;

  INSERT INTO post_stats AS s (post_id, applications) VALUES (p_post, GREATEST(d_total, 0))
  ON CONFLICT (post_id) DO UPDATE SET applications = GREATEST(s.applications + d_total, 0);

  BEGIN
    INSERT INTO account_stats AS a (account_type, account_id, applications, applications_pending)
    VALUES (p.account_type, p.account_id, GREATEST(d_total, 0), GREATEST(d_pending, 0))
    ON CONFLICT (account_type, account_id) DO UPDATE SET
      applications         = GREATEST(a.applications + d_total, 0),
      applications_pending = GREATEST(a.applications_pending + d_pending, 0),
      updated_at           = now();

    IF p_daily THEN
      INSERT INTO account_daily_stats AS d (account_type, account_id, day, applications)
      VALUES (p.account_type, p.account_id, stats_today(), 1)
      ON CONFLICT (account_type, account_id, day) DO UPDATE SET applications = d.applications + 1;
    END IF;

    IF p.account_type IN ('organization', 'institution') THEN
      PERFORM pg_notify('account_stats_changed', p.account_type || ':' || p.account_id::text);
    END IF;
  END;
END $$;

CREATE OR REPLACE FUNCTION trg_post_applications_stats() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  old_active integer := 0;
  new_active integer := 0;
  old_pending integer := 0;
  new_pending integer := 0;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    old_active  := (OLD.status <> 'withdrawn')::int;
    old_pending := (OLD.status = 'submitted')::int;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    new_active  := (NEW.status <> 'withdrawn')::int;
    new_pending := (NEW.status = 'submitted')::int;
  END IF;
  IF new_active - old_active = 0 AND new_pending - old_pending = 0 THEN
    RETURN NULL;
  END IF;
  PERFORM stats_applications_add(
    COALESCE(NEW.post_id, OLD.post_id),
    new_active - old_active,
    new_pending - old_pending,
    TG_OP = 'INSERT' AND new_active = 1
  );
  RETURN NULL;
END $$;

CREATE TRIGGER post_applications_stats
  AFTER INSERT OR DELETE OR UPDATE OF "status" ON "post_applications"
  FOR EACH ROW EXECUTE FUNCTION trg_post_applications_stats();

-- --------------------------------------------------------------- backfill

INSERT INTO post_stats (post_id, applications)
SELECT post_id, count(*)::int FROM post_applications WHERE status <> 'withdrawn' GROUP BY post_id
ON CONFLICT (post_id) DO UPDATE SET applications = EXCLUDED.applications;

INSERT INTO account_stats (account_type, account_id, applications, applications_pending)
SELECT p.account_type, p.account_id,
       count(*) FILTER (WHERE a.status <> 'withdrawn')::int,
       count(*) FILTER (WHERE a.status = 'submitted')::int
FROM post_applications a JOIN posts p ON p.id = a.post_id
GROUP BY p.account_type, p.account_id
ON CONFLICT (account_type, account_id) DO UPDATE SET
  applications = EXCLUDED.applications,
  applications_pending = EXCLUDED.applications_pending,
  updated_at = now();

INSERT INTO account_daily_stats (account_type, account_id, day, applications)
SELECT p.account_type, p.account_id, (a.created_at AT TIME ZONE 'Asia/Kolkata')::date, count(*)::int
FROM post_applications a JOIN posts p ON p.id = a.post_id
WHERE a.status <> 'withdrawn' AND a.created_at >= now() - interval '31 days'
GROUP BY 1, 2, 3
ON CONFLICT (account_type, account_id, day) DO UPDATE SET applications = EXCLUDED.applications;
