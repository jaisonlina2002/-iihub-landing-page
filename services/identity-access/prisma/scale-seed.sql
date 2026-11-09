-- Scale seed for A.1: 100k users, 1M posts, 1M notifications, 5M engagement
-- rows, 200k alert rules. Deterministic (setseed) so runs are comparable.
-- Target DB must be iihub_scale ONLY - never iihub_test or iihub_local.
SELECT setseed(0.42);

BEGIN;

-- 100,000 users -------------------------------------------------------------
CREATE TEMP TABLE seed_users AS
SELECT row_number() OVER () - 1 AS idx, gen_random_uuid() AS id
FROM generate_series(1, 100000);

INSERT INTO users (user_id, full_name, first_name, email, username,
                   account_state, account_type, email_verified, visibility,
                   allow_alert_matching, consent_at, created_at, updated_at)
SELECT id,
       'User ' || idx,
       'User',
       'scale' || idx || '@example.test',
       'scale' || idx,
       'active',
       'individual',
       true,
       CASE WHEN idx % 5 = 0 THEN 'private' ELSE 'public' END,
       idx % 7 <> 0,                       -- ~14% opted out of alert matching
       now() - interval '30 days',
       now() - interval '30 days',
       now()
FROM seed_users;

-- 1,000,000 posts -----------------------------------------------------------
CREATE TEMP TABLE seed_posts AS
SELECT row_number() OVER () - 1 AS idx, gen_random_uuid() AS id
FROM generate_series(1, 1000000);

INSERT INTO posts (id, account_type, account_id, author_id, post_type, status,
                   title, body, details, published_at, created_at, updated_at)
SELECT p.id,
       'individual',
       u.id,
       u.id,
       CASE p.idx % 6 WHEN 0 THEN 'ug_stem_project' WHEN 1 THEN 'hackathon'
                      WHEN 2 THEN 'job_opening' WHEN 3 THEN 'internship_opening'
                      WHEN 4 THEN 'lab_resource' ELSE 'research_paper' END,
       'published',
       'Post ' || p.idx,
       'Body for post ' || p.idx,
       jsonb_build_object(
         'location', (ARRAY['Trichy','Chennai','Coimbatore','Bangalore','Pune','Delhi'])[p.idx % 6 + 1],
         'venue', 'Venue ' || (p.idx % 50),
         'city', (ARRAY['Trichy','Chennai','Coimbatore','Bangalore','Pune','Delhi'])[p.idx % 6 + 1]
       ),
       now() - (p.idx % 90) * interval '1 day',
       now() - (p.idx % 90) * interval '1 day',
       now()
FROM seed_posts p
JOIN seed_users u ON u.idx = (p.idx * 7) % 100000;

-- 1,000,000 notifications ---------------------------------------------------
INSERT INTO notifications (id, user_id, type, title, body, is_read, event_id,
                           created_at, data)
SELECT gen_random_uuid(),
       u.id,
       (ARRAY['post_liked','comment','connection_request','connection_accepted',
              'mention','post_published','custom_match','security_alert'])[n % 8 + 1],
       'Notification ' || n,
       'Body ' || n,
       n % 3 <> 0,                         -- ~33% unread
       gen_random_uuid(),
       now() - (n % 180) * interval '1 hour',
       jsonb_build_object('k', n % 5)
FROM generate_series(1, 1000000) AS n
JOIN seed_users u ON u.idx = n % 100000;

-- 5,000,000 engagement rows (4M likes + 800k comments + 200k reshares) -------
-- 4 likes per post on average. (post, user) must be unique, so the user index
-- is derived from the post index and a 0-3 slot: within one post the four slots
-- give four consecutive user indices, never a repeat.
INSERT INTO post_likes (post_id, user_id, created_at)
SELECT p.id, u.id, now() - ((p.idx + s) % 90) * interval '1 day'
FROM seed_posts p
CROSS JOIN generate_series(0, 3) AS s
JOIN seed_users u ON u.idx = ((p.idx * 4 + s) % 100000);

INSERT INTO post_comments (id, post_id, author_id, body, created_at)
SELECT gen_random_uuid(), p.id, u.id, 'Comment ' || g,
       now() - (g % 90) * interval '1 day'
FROM generate_series(1, 800000) AS g
JOIN seed_posts p ON p.idx = (g * 3) % 1000000
JOIN seed_users u ON u.idx = (g * 17) % 100000;

INSERT INTO post_reshares (post_id, user_id, created_at)
SELECT p.id, u.id, now() - (g % 90) * interval '1 day'
FROM generate_series(1, 200000) AS g
JOIN seed_posts p ON p.idx = (g * 5) % 1000000
JOIN seed_users u ON u.idx = (g * 19) % 100000;

-- 200,000 alert rules + anchors --------------------------------------------
CREATE TEMP TABLE seed_rules AS
SELECT row_number() OVER () - 1 AS idx, gen_random_uuid() AS id
FROM generate_series(1, 200000);

INSERT INTO notification_rules (id, user_id, name, enabled, bell, email,
                                conditions, original_query, created_at, updated_at)
SELECT r.id,
       u.id,
       'Alert ' || r.idx,
       r.idx % 10 <> 0,                    -- 90% enabled
       true,
       r.idx % 4 = 0,                      -- 25% email
       jsonb_build_object(
         'all', jsonb_build_array(
           jsonb_build_object('facet','word','value','job'),
           jsonb_build_object('facet','city','value',
             (ARRAY['Trichy','Chennai','Coimbatore','Bangalore','Pune','Delhi'])[r.idx % 6 + 1])
         )
       ),
       'job in city',
       now() - interval '10 days',
       now()
FROM seed_rules r
JOIN seed_users u ON u.idx = r.idx * 3 % 100000;

INSERT INTO notification_rule_anchors (rule_id, facet, value)
SELECT r.id, 'city',
       (ARRAY['Trichy','Chennai','Coimbatore','Bangalore','Pune','Delhi'])[r.idx % 6 + 1]
FROM seed_rules r;

INSERT INTO notification_rule_anchors (rule_id, facet, value)
SELECT r.id, 'keyword', 'job' FROM seed_rules r;

-- notification preferences for every user (digest query reads this)
INSERT INTO notification_preferences (id, user_id, in_app, email_digest, digest_hour, updated_at)
SELECT gen_random_uuid(), id, true, idx % 3 = 0, idx % 24, now()
FROM seed_users;

-- a few alert_matches so the history/digest queries have rows to chew on
INSERT INTO alert_matches (id, rule_id, user_id, post_id, matched_at, notified)
SELECT gen_random_uuid(), r.id, nr.user_id, p.id,
       now() - (m % 72) * interval '1 hour', m % 2 = 0
FROM generate_series(1, 500000) AS m
JOIN seed_rules r ON r.idx = m % 200000
JOIN notification_rules nr ON nr.id = r.id
JOIN seed_posts p ON p.idx = (m * 11) % 1000000;

-- some outbox rows for the outbox claim query
INSERT INTO email_outbox (id, user_id, kind, subject, html, text, dedupe_key,
                          status, attempts, next_attempt_at, created_at)
SELECT gen_random_uuid(), u.id, 'digest', 'Digest ' || o, '<p>x</p>', 'x',
       'seed:' || o, 'pending', 0, now() - interval '1 minute',
       now() - interval '5 minutes'
FROM generate_series(1, 50000) AS o
JOIN seed_users u ON u.idx = o % 100000;

COMMIT;

ANALYZE users, posts, notifications, post_likes, post_comments, post_reshares,
         notification_rules, notification_rule_anchors, notification_preferences,
         alert_matches, email_outbox, alert_match_jobs;
