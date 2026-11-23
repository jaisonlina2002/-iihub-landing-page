-- Live dashboard signal. Whenever an account's counters move, tell listening
-- API instances which account changed. Postgres delivers NOTIFY only when the
-- transaction commits (never for a rollback) and collapses identical payloads
-- within one transaction, so the signal is never ahead of the data and a
-- burst inside one transaction is one message. The payload is only
-- "<account_type>:<account_id>" - no personal data leaves the database.

CREATE OR REPLACE FUNCTION stats_account_add(
  p_type varchar, p_id uuid,
  d_likes integer, d_comments integer, d_reshares integer,
  d_followers integer, d_published integer, d_draft integer
) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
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

  -- Only organisations and institutions have a live dashboard.
  IF p_type IN ('organization', 'institution') THEN
    PERFORM pg_notify('account_stats_changed', p_type || ':' || p_id::text);
  END IF;
END $$;
