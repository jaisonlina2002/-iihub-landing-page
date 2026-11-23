-- Account and post counters for the live dashboard (AGENTS.md rule 3: no
-- count(*) on a hot path). The dashboard refreshes on every live event, so its
-- figures must be primary-key reads, not counts over post_likes / comments.
--
-- Kept by triggers, in the same transaction as the change that moves them, so
-- the numbers can never drift from the rows (no app code path can forget one).
--
--   post_stats           likes / comments / reshares per post
--   account_stats        totals per posting account (engagement on its
--                        not-deleted posts, followers, published, drafts)
--   account_daily_stats  NEW likes / comments / reshares / follows / posts per
--                        day (IST), for the 30-day trend. Gross activity: an
--                        unlike does not reach back into an earlier day.
--
-- Hot-row note: every like on an account's posts updates that account's one
-- account_stats row and today's daily row. That serialises likes per account,
-- which is fine at 100k users (a few hundred a second per account at most).
-- If one account ever becomes that hot, move the increments to Redis + a
-- periodic flush. Not measured with EXPLAIN on 1M rows.
-- ---------------------------------------------------------------------------

CREATE TABLE "post_stats" (
  "post_id"  uuid    PRIMARY KEY REFERENCES "posts"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "likes"    integer NOT NULL DEFAULT 0,
  "comments" integer NOT NULL DEFAULT 0,
  "reshares" integer NOT NULL DEFAULT 0
);

CREATE TABLE "account_stats" (
  "account_type"    varchar(20) NOT NULL,
  "account_id"      uuid        NOT NULL,
  "likes"           bigint      NOT NULL DEFAULT 0,
  "comments"        bigint      NOT NULL DEFAULT 0,
  "reshares"        bigint      NOT NULL DEFAULT 0,
  "followers"       bigint      NOT NULL DEFAULT 0,
  "posts_published" integer     NOT NULL DEFAULT 0,
  "posts_draft"     integer     NOT NULL DEFAULT 0,
  "updated_at"      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("account_type", "account_id"),
  CONSTRAINT "account_stats_account_type_check"
    CHECK ("account_type" IN ('individual', 'organization', 'institution'))
);

CREATE TABLE "account_daily_stats" (
  "account_type"    varchar(20) NOT NULL,
  "account_id"      uuid        NOT NULL,
  "day"             date        NOT NULL,
  "likes"           integer     NOT NULL DEFAULT 0,
  "comments"        integer     NOT NULL DEFAULT 0,
  "reshares"        integer     NOT NULL DEFAULT 0,
  "follows"         integer     NOT NULL DEFAULT 0,
  "posts_published" integer     NOT NULL DEFAULT 0,
  -- The primary key is also the read index: one account, a 30-day range.
  PRIMARY KEY ("account_type", "account_id", "day"),
  CONSTRAINT "account_daily_stats_account_type_check"
    CHECK ("account_type" IN ('individual', 'organization', 'institution'))
);

-- One account's newest published posts (dashboard activity and top posts).
-- posts_account_status_idx orders by updated_at, not published_at.
CREATE INDEX "posts_account_published_idx"
  ON "posts" ("account_type", "account_id", "published_at" DESC, "id" DESC)
  WHERE "deleted_at" IS NULL AND "status" = 'published';

-- --------------------------------------------------------------- helpers

CREATE OR REPLACE FUNCTION stats_today() RETURNS date
LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date $$;

CREATE OR REPLACE FUNCTION stats_account_add(
  p_type varchar, p_id uuid,
  d_likes integer, d_comments integer, d_reshares integer,
  d_followers integer, d_published integer, d_draft integer
) RETURNS void LANGUAGE sql AS $$
  INSERT INTO account_stats AS s
    (account_type, account_id, likes, comments, reshares, followers, posts_published, posts_draft)
  VALUES
    (p_type, p_id, GREATEST(d_likes, 0), GREATEST(d_comments, 0), GREATEST(d_reshares, 0),
     GREATEST(d_followers, 0), GREATEST(d_published, 0), GREATEST(d_draft, 0))
  ON CONFLICT (account_type, account_id) DO UPDATE SET
    likes           = GREATEST(s.likes + d_likes, 0),
    comments        = GREATEST(s.comments + d_comments, 0),
    reshares        = GREATEST(s.reshares + d_reshares, 0),
    followers       = GREATEST(s.followers + d_followers, 0),
    posts_published = GREATEST(s.posts_published + d_published, 0),
    posts_draft     = GREATEST(s.posts_draft + d_draft, 0),
    updated_at      = now();
$$;

CREATE OR REPLACE FUNCTION stats_daily_add(
  p_type varchar, p_id uuid,
  d_likes integer, d_comments integer, d_reshares integer,
  d_follows integer, d_published integer
) RETURNS void LANGUAGE sql AS $$
  INSERT INTO account_daily_stats AS d
    (account_type, account_id, day, likes, comments, reshares, follows, posts_published)
  VALUES (p_type, p_id, stats_today(), d_likes, d_comments, d_reshares, d_follows, d_published)
  ON CONFLICT (account_type, account_id, day) DO UPDATE SET
    likes           = d.likes + EXCLUDED.likes,
    comments        = d.comments + EXCLUDED.comments,
    reshares        = d.reshares + EXCLUDED.reshares,
    follows         = d.follows + EXCLUDED.follows,
    posts_published = d.posts_published + EXCLUDED.posts_published;
$$;

CREATE OR REPLACE FUNCTION stats_post_add(
  p_post uuid, d_likes integer, d_comments integer, d_reshares integer
) RETURNS void LANGUAGE sql AS $$
  INSERT INTO post_stats AS p (post_id, likes, comments, reshares)
  VALUES (p_post, GREATEST(d_likes, 0), GREATEST(d_comments, 0), GREATEST(d_reshares, 0))
  ON CONFLICT (post_id) DO UPDATE SET
    likes    = GREATEST(p.likes + d_likes, 0),
    comments = GREATEST(p.comments + d_comments, 0),
    reshares = GREATEST(p.reshares + d_reshares, 0);
$$;

-- One engagement change on one post: per-post counter always; account total
-- only while the post is not deleted; today's activity only for additions.
CREATE OR REPLACE FUNCTION stats_engagement(
  p_post uuid, d_likes integer, d_comments integer, d_reshares integer, p_daily boolean
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  p record;
BEGIN
  SELECT account_type, account_id, deleted_at INTO p FROM posts WHERE id = p_post;
  -- The post is already gone (a cascade from deleting it): nothing to count.
  IF NOT FOUND THEN RETURN; END IF;

  PERFORM stats_post_add(p_post, d_likes, d_comments, d_reshares);
  IF p.deleted_at IS NULL THEN
    PERFORM stats_account_add(p.account_type, p.account_id, d_likes, d_comments, d_reshares, 0, 0, 0);
    IF p_daily THEN
      PERFORM stats_daily_add(p.account_type, p.account_id,
        GREATEST(d_likes, 0), GREATEST(d_comments, 0), GREATEST(d_reshares, 0), 0, 0);
    END IF;
  END IF;
END $$;

-- --------------------------------------------------------------- triggers

CREATE OR REPLACE FUNCTION trg_post_likes_stats() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM stats_engagement(NEW.post_id, 1, 0, 0, true);
  ELSE
    PERFORM stats_engagement(OLD.post_id, -1, 0, 0, false);
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION trg_post_reshares_stats() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM stats_engagement(NEW.post_id, 0, 0, 1, true);
  ELSE
    PERFORM stats_engagement(OLD.post_id, 0, 0, -1, false);
  END IF;
  RETURN NULL;
END $$;

-- Comments are soft-deleted: a comment counts while deleted_at IS NULL.
CREATE OR REPLACE FUNCTION trg_post_comments_stats() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.deleted_at IS NULL THEN
      PERFORM stats_engagement(NEW.post_id, 0, 1, 0, true);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
      PERFORM stats_engagement(NEW.post_id, 0, -1, 0, false);
    ELSIF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
      PERFORM stats_engagement(NEW.post_id, 0, 1, 0, false);
    END IF;
  ELSE
    IF OLD.deleted_at IS NULL THEN
      PERFORM stats_engagement(OLD.post_id, 0, -1, 0, false);
    END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION trg_org_follows_stats() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM stats_account_add('organization', NEW.org_id, 0, 0, 0, 1, 0, 0);
    PERFORM stats_daily_add('organization', NEW.org_id, 0, 0, 0, 1, 0);
  ELSE
    PERFORM stats_account_add('organization', OLD.org_id, 0, 0, 0, -1, 0, 0);
  END IF;
  RETURN NULL;
END $$;

-- A post's contribution to its account: its status bucket and, while it is not
-- deleted, its engagement. INSERT / UPDATE run after the write; DELETE runs
-- before it, while post_stats still holds the post's numbers (the cascade
-- removes them right after).
CREATE OR REPLACE FUNCTION trg_posts_stats() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  n_likes integer;
  n_comments integer;
  n_reshares integer;
  old_live boolean;
  new_live boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.deleted_at IS NULL THEN
      PERFORM stats_account_add(NEW.account_type, NEW.account_id, 0, 0, 0, 0,
        (NEW.status = 'published')::int, (NEW.status = 'draft')::int);
      IF NEW.status = 'published' THEN
        PERFORM stats_daily_add(NEW.account_type, NEW.account_id, 0, 0, 0, 0, 1);
      END IF;
    END IF;
    RETURN NULL;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Most updates are edits: nothing the counters care about changed.
    IF OLD.status = NEW.status
       AND (OLD.deleted_at IS NULL) = (NEW.deleted_at IS NULL)
       AND OLD.account_type = NEW.account_type
       AND OLD.account_id = NEW.account_id THEN
      RETURN NULL;
    END IF;

    SELECT likes, comments, reshares INTO n_likes, n_comments, n_reshares
      FROM post_stats WHERE post_id = OLD.id;
    n_likes := COALESCE(n_likes, 0); n_comments := COALESCE(n_comments, 0); n_reshares := COALESCE(n_reshares, 0);
    old_live := OLD.deleted_at IS NULL;
    new_live := NEW.deleted_at IS NULL;

    IF old_live THEN
      PERFORM stats_account_add(OLD.account_type, OLD.account_id,
        -n_likes, -n_comments, -n_reshares, 0,
        -((OLD.status = 'published')::int), -((OLD.status = 'draft')::int));
    END IF;
    IF new_live THEN
      PERFORM stats_account_add(NEW.account_type, NEW.account_id,
        n_likes, n_comments, n_reshares, 0,
        (NEW.status = 'published')::int, (NEW.status = 'draft')::int);
      -- A publication, not a restore: only a status change counts as new.
      IF NEW.status = 'published' AND OLD.status <> 'published' THEN
        PERFORM stats_daily_add(NEW.account_type, NEW.account_id, 0, 0, 0, 0, 1);
      END IF;
    END IF;
    RETURN NULL;
  END IF;

  -- BEFORE DELETE
  IF OLD.deleted_at IS NULL THEN
    SELECT likes, comments, reshares INTO n_likes, n_comments, n_reshares
      FROM post_stats WHERE post_id = OLD.id;
    n_likes := COALESCE(n_likes, 0); n_comments := COALESCE(n_comments, 0); n_reshares := COALESCE(n_reshares, 0);
    PERFORM stats_account_add(OLD.account_type, OLD.account_id,
      -n_likes, -n_comments, -n_reshares, 0,
      -((OLD.status = 'published')::int), -((OLD.status = 'draft')::int));
  END IF;
  RETURN OLD;
END $$;

CREATE TRIGGER post_likes_stats AFTER INSERT OR DELETE ON "post_likes"
  FOR EACH ROW EXECUTE FUNCTION trg_post_likes_stats();
CREATE TRIGGER post_reshares_stats AFTER INSERT OR DELETE ON "post_reshares"
  FOR EACH ROW EXECUTE FUNCTION trg_post_reshares_stats();
CREATE TRIGGER post_comments_stats AFTER INSERT OR UPDATE OF deleted_at OR DELETE ON "post_comments"
  FOR EACH ROW EXECUTE FUNCTION trg_post_comments_stats();
CREATE TRIGGER org_follows_stats AFTER INSERT OR DELETE ON "org_follows"
  FOR EACH ROW EXECUTE FUNCTION trg_org_follows_stats();
CREATE TRIGGER posts_stats_write AFTER INSERT OR UPDATE OF status, deleted_at, account_type, account_id ON "posts"
  FOR EACH ROW EXECUTE FUNCTION trg_posts_stats();
CREATE TRIGGER posts_stats_delete BEFORE DELETE ON "posts"
  FOR EACH ROW EXECUTE FUNCTION trg_posts_stats();

-- --------------------------------------------------------------- backfill
-- One-off: rebuild every counter from the rows. Overwrites (not adds), so a
-- trigger firing during the deploy cannot be double counted for long.

INSERT INTO post_stats (post_id, likes, comments, reshares)
SELECT p.id,
       COALESCE(l.n, 0), COALESCE(c.n, 0), COALESCE(r.n, 0)
FROM posts p
LEFT JOIN (SELECT post_id, count(*)::int n FROM post_likes GROUP BY post_id) l ON l.post_id = p.id
LEFT JOIN (SELECT post_id, count(*)::int n FROM post_comments WHERE deleted_at IS NULL GROUP BY post_id) c ON c.post_id = p.id
LEFT JOIN (SELECT post_id, count(*)::int n FROM post_reshares GROUP BY post_id) r ON r.post_id = p.id
WHERE l.n IS NOT NULL OR c.n IS NOT NULL OR r.n IS NOT NULL
ON CONFLICT (post_id) DO UPDATE SET
  likes = EXCLUDED.likes, comments = EXCLUDED.comments, reshares = EXCLUDED.reshares;

INSERT INTO account_stats (account_type, account_id, likes, comments, reshares, followers, posts_published, posts_draft)
SELECT k.account_type, k.account_id,
       COALESCE(e.likes, 0), COALESCE(e.comments, 0), COALESCE(e.reshares, 0),
       COALESCE(f.n, 0), COALESCE(pc.published, 0), COALESCE(pc.drafts, 0)
FROM (
  -- Every account that has a post or a follower, once.
  SELECT account_type, account_id FROM posts WHERE deleted_at IS NULL
  UNION
  SELECT 'organization', org_id FROM org_follows
) k
LEFT JOIN (
  SELECT account_type, account_id,
         count(*) FILTER (WHERE status = 'published')::int AS published,
         count(*) FILTER (WHERE status = 'draft')::int AS drafts
  FROM posts WHERE deleted_at IS NULL
  GROUP BY account_type, account_id
) pc ON pc.account_type = k.account_type AND pc.account_id = k.account_id
LEFT JOIN (
  SELECT p.account_type, p.account_id,
         sum(s.likes) AS likes, sum(s.comments) AS comments, sum(s.reshares) AS reshares
  FROM posts p JOIN post_stats s ON s.post_id = p.id
  WHERE p.deleted_at IS NULL
  GROUP BY p.account_type, p.account_id
) e ON e.account_type = k.account_type AND e.account_id = k.account_id
LEFT JOIN (
  SELECT org_id, count(*) AS n FROM org_follows GROUP BY org_id
) f ON k.account_type = 'organization' AND f.org_id = k.account_id
ON CONFLICT (account_type, account_id) DO UPDATE SET
  likes = EXCLUDED.likes, comments = EXCLUDED.comments, reshares = EXCLUDED.reshares,
  followers = EXCLUDED.followers,
  posts_published = EXCLUDED.posts_published, posts_draft = EXCLUDED.posts_draft,
  updated_at = now();

-- The last 30 days of activity, so the trend is not empty on day one.
INSERT INTO account_daily_stats (account_type, account_id, day, likes, comments, reshares, follows, posts_published)
SELECT account_type, account_id, day,
       sum(likes)::int, sum(comments)::int, sum(reshares)::int, sum(follows)::int, sum(published)::int
FROM (
  SELECT p.account_type, p.account_id, (x.created_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
         1 AS likes, 0 AS comments, 0 AS reshares, 0 AS follows, 0 AS published
  FROM post_likes x JOIN posts p ON p.id = x.post_id
  WHERE p.deleted_at IS NULL AND x.created_at >= now() - interval '31 days'
  UNION ALL
  SELECT p.account_type, p.account_id, (x.created_at AT TIME ZONE 'Asia/Kolkata')::date, 0, 1, 0, 0, 0
  FROM post_comments x JOIN posts p ON p.id = x.post_id
  WHERE p.deleted_at IS NULL AND x.deleted_at IS NULL AND x.created_at >= now() - interval '31 days'
  UNION ALL
  SELECT p.account_type, p.account_id, (x.created_at AT TIME ZONE 'Asia/Kolkata')::date, 0, 0, 1, 0, 0
  FROM post_reshares x JOIN posts p ON p.id = x.post_id
  WHERE p.deleted_at IS NULL AND x.created_at >= now() - interval '31 days'
  UNION ALL
  SELECT 'organization', f.org_id, (f.created_at AT TIME ZONE 'Asia/Kolkata')::date, 0, 0, 0, 1, 0
  FROM org_follows f WHERE f.created_at >= now() - interval '31 days'
  UNION ALL
  SELECT p.account_type, p.account_id, (p.published_at AT TIME ZONE 'Asia/Kolkata')::date, 0, 0, 0, 0, 1
  FROM posts p
  WHERE p.deleted_at IS NULL AND p.status = 'published' AND p.published_at >= now() - interval '31 days'
) events
GROUP BY account_type, account_id, day
ON CONFLICT (account_type, account_id, day) DO UPDATE SET
  likes = EXCLUDED.likes, comments = EXCLUDED.comments, reshares = EXCLUDED.reshares,
  follows = EXCLUDED.follows, posts_published = EXCLUDED.posts_published;
