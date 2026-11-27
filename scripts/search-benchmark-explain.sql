-- Isolated EXPLAIN (ANALYZE, BUFFERS) plans for PostgreSQL-only search queries.
-- Run against the benchmark database ONLY (never staging or production).
-- Adult principal: 00000000-0000-4000-8000-000000000001 (person1)

-- 1. People search with MATERIALIZED top-500 candidate CTE + proximity (COMMON: 'person')
EXPLAIN (ANALYZE, BUFFERS)
WITH
  me AS (
    SELECT user_id, institution_id,
           NULLIF(lower(f_unaccent(btrim(split_part(coalesce(location, ''), ',', 1)))), '') AS city
    FROM users WHERE user_id = '00000000-0000-4000-8000-000000000001'::uuid
  ),
  my_schools AS (
    SELECT institution_id FROM me WHERE institution_id IS NOT NULL
    UNION
    SELECT institution_id FROM user_education WHERE user_id = '00000000-0000-4000-8000-000000000001'::uuid AND institution_id IS NOT NULL
  ),
  my_orgs AS (
    SELECT organization_id FROM user_employment WHERE user_id = '00000000-0000-4000-8000-000000000001'::uuid AND organization_id IS NOT NULL
  ),
  friends AS (
    SELECT CASE WHEN requester_id = '00000000-0000-4000-8000-000000000001'::uuid THEN addressee_id ELSE requester_id END AS other_id
    FROM user_connections
    WHERE status = 'accepted' AND (requester_id = '00000000-0000-4000-8000-000000000001'::uuid OR addressee_id = '00000000-0000-4000-8000-000000000001'::uuid)
    LIMIT 500
  ),
  candidates AS MATERIALIZED (
    SELECT u.user_id, u.full_name, u.username, u.verification_badge, u.date_of_birth, u.institution_id, u.location,
           CASE WHEN (u.date_of_birth IS NOT NULL AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years') AND lower(u.username) = 'person') THEN 0
                WHEN lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent('person%')) OR (u.date_of_birth IS NOT NULL AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years') AND lower(u.username) LIKE 'person%') THEN 1
                ELSE 2 END AS rank,
           round(similarity(lower(f_unaccent(u.full_name)), lower(f_unaccent('person'))) * 1000)::int AS sim_bucket,
           lower(f_unaccent(u.full_name)) AS lname
    FROM users u
    WHERE u.deleted_at IS NULL AND u.account_type = 'individual' AND u.account_state = 'active'
      AND u.visibility = 'public' AND u.allow_alert_matching
      AND u.user_id <> '00000000-0000-4000-8000-000000000001'::uuid
      AND (lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent('%person%')) OR (u.date_of_birth IS NOT NULL AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years') AND lower(u.username) LIKE '%person%'))
      AND NOT EXISTS (
        SELECT 1 FROM user_connections b
        WHERE b.status = 'blocked'
          AND ((b.requester_id = u.user_id AND b.addressee_id = '00000000-0000-4000-8000-000000000001'::uuid)
            OR (b.requester_id = '00000000-0000-4000-8000-000000000001'::uuid AND b.addressee_id = u.user_id))
      )
    ORDER BY rank ASC, sim_bucket DESC, lname ASC, u.user_id ASC
    LIMIT 500
  ),
  ranked AS (
    SELECT u.user_id, u.full_name, u.username, u.verification_badge, u.rank,
           CASE WHEN u.date_of_birth IS NULL OR u.date_of_birth > (CURRENT_DATE - INTERVAL '18 years') THEN 0
                ELSE ((CASE WHEN u.user_id IN (SELECT other_id FROM friends) THEN 400 ELSE 0 END)
                    + (CASE WHEN EXISTS (SELECT 1 FROM user_connections mc WHERE mc.status = 'accepted' AND ((mc.requester_id = u.user_id AND mc.addressee_id IN (SELECT other_id FROM friends)) OR (mc.addressee_id = u.user_id AND mc.requester_id IN (SELECT other_id FROM friends)))) THEN 200 ELSE 0 END)
                    + (CASE WHEN (u.institution_id IN (SELECT institution_id FROM my_schools) OR EXISTS (SELECT 1 FROM user_education ue WHERE ue.user_id = u.user_id AND ue.institution_id IN (SELECT institution_id FROM my_schools)) OR EXISTS (SELECT 1 FROM user_employment um WHERE um.user_id = u.user_id AND um.organization_id IN (SELECT organization_id FROM my_orgs))) THEN 100 ELSE 0 END)
                    + (CASE WHEN (SELECT city FROM me) IS NOT NULL AND NULLIF(lower(f_unaccent(btrim(split_part(coalesce(u.location, ''), ',', 1)))), '') = (SELECT city FROM me) THEN 30 ELSE 0 END))
           END::int AS proximity,
           u.sim_bucket, u.lname
    FROM candidates u
  )
SELECT * FROM ranked t
ORDER BY t.rank ASC, t.proximity DESC, t.sim_bucket DESC, t.lname ASC, t.user_id ASC
LIMIT 21;

-- 2. People search (RARE: 'person99999', ACCENTED: 'José', PREFIX: 'buil')
EXPLAIN (ANALYZE, BUFFERS)
SELECT u.user_id, u.full_name, u.username
FROM users u
WHERE u.deleted_at IS NULL AND u.account_type = 'individual' AND u.account_state = 'active'
  AND u.visibility = 'public' AND u.allow_alert_matching
  AND (lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent('%person99999%')) OR lower(u.username) LIKE '%person99999%')
ORDER BY lower(f_unaccent(u.full_name)) ASC, u.user_id ASC
LIMIT 21;

EXPLAIN (ANALYZE, BUFFERS)
SELECT u.user_id, u.full_name, u.username
FROM users u
WHERE u.deleted_at IS NULL AND u.account_type = 'individual' AND u.account_state = 'active'
  AND u.visibility = 'public' AND u.allow_alert_matching
  AND (lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent('%José%')) OR lower(u.username) LIKE '%jose%')
ORDER BY lower(f_unaccent(u.full_name)) ASC, u.user_id ASC
LIMIT 21;

EXPLAIN (ANALYZE, BUFFERS)
SELECT u.user_id, u.full_name, u.username
FROM users u
WHERE u.deleted_at IS NULL AND u.account_type = 'individual' AND u.account_state = 'active'
  AND u.visibility = 'public' AND u.allow_alert_matching
  AND (lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent('%buil%')) OR lower(u.username) LIKE '%buil%')
ORDER BY lower(f_unaccent(u.full_name)) ASC, u.user_id ASC
LIMIT 21;

-- 3. Posts search with UNION + LIMIT 1000 per branch (COMMON: 'benchmark:*', RARE: '999999:*', ACCENTED: 'José:*', PREFIX: 'buil:*')
EXPLAIN (ANALYZE, BUFFERS)
WITH candidates AS MATERIALIZED (
  (SELECT p.id FROM posts p WHERE p.status = 'published' AND p.deleted_at IS NULL AND p.search_tsv @@ to_tsquery('iihub_english', 'benchmark:*') ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
  UNION
  (SELECT p.id FROM posts p WHERE p.status = 'published' AND p.deleted_at IS NULL AND lower(f_unaccent(p.title)) LIKE lower(f_unaccent('%benchmark%')) ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
  UNION
  (SELECT p.id FROM users a JOIN posts p ON p.author_id = a.user_id WHERE a.deleted_at IS NULL AND a.account_state = 'active' AND to_tsvector('iihub_simple', coalesce(a.full_name, '')) @@ to_tsquery('iihub_simple', 'benchmark:*') AND p.status = 'published' AND p.deleted_at IS NULL ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
),
t AS (
  SELECT p.id, p.title, p.published_at,
         round((ts_rank_cd(p.search_tsv || setweight(to_tsvector('iihub_simple', coalesce(a.full_name, '')), 'C'), to_tsquery('iihub_english', 'benchmark:*')) * 1.0 + similarity(lower(f_unaccent(coalesce(p.title, ''))), lower(f_unaccent('benchmark'))) * 0.5) * 1000)::int AS rank_bucket
  FROM candidates c
  JOIN posts p ON p.id = c.id
  JOIN users a ON a.user_id = p.author_id
  WHERE p.status = 'published' AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND a.account_state = 'active'
    AND (p.audience = 'public' OR (p.audience = 'institution' AND p.account_id = '20000000-0000-4000-8000-000000000001'::uuid))
)
SELECT * FROM t ORDER BY t.rank_bucket DESC, t.published_at DESC, t.id DESC LIMIT 21;

EXPLAIN (ANALYZE, BUFFERS)
WITH candidates AS MATERIALIZED (
  (SELECT p.id FROM posts p WHERE p.status = 'published' AND p.deleted_at IS NULL AND p.search_tsv @@ to_tsquery('iihub_english', '999999:*') ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
  UNION
  (SELECT p.id FROM posts p WHERE p.status = 'published' AND p.deleted_at IS NULL AND lower(f_unaccent(p.title)) LIKE lower(f_unaccent('%999999%')) ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
  UNION
  (SELECT p.id FROM users a JOIN posts p ON p.author_id = a.user_id WHERE a.deleted_at IS NULL AND a.account_state = 'active' AND to_tsvector('iihub_simple', coalesce(a.full_name, '')) @@ to_tsquery('iihub_simple', '999999:*') AND p.status = 'published' AND p.deleted_at IS NULL ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
),
t AS (
  SELECT p.id, p.title, p.published_at,
         round((ts_rank_cd(p.search_tsv || setweight(to_tsvector('iihub_simple', coalesce(a.full_name, '')), 'C'), to_tsquery('iihub_english', '999999:*')) * 1.0 + similarity(lower(f_unaccent(coalesce(p.title, ''))), lower(f_unaccent('999999'))) * 0.5) * 1000)::int AS rank_bucket
  FROM candidates c
  JOIN posts p ON p.id = c.id
  JOIN users a ON a.user_id = p.author_id
  WHERE p.status = 'published' AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND a.account_state = 'active'
    AND (p.audience = 'public' OR (p.audience = 'institution' AND p.account_id = '20000000-0000-4000-8000-000000000001'::uuid))
)
SELECT * FROM t ORDER BY t.rank_bucket DESC, t.published_at DESC, t.id DESC LIMIT 21;

EXPLAIN (ANALYZE, BUFFERS)
WITH candidates AS MATERIALIZED (
  (SELECT p.id FROM posts p WHERE p.status = 'published' AND p.deleted_at IS NULL AND p.search_tsv @@ to_tsquery('iihub_english', 'José:*') ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
  UNION
  (SELECT p.id FROM posts p WHERE p.status = 'published' AND p.deleted_at IS NULL AND lower(f_unaccent(p.title)) LIKE lower(f_unaccent('%José%')) ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
  UNION
  (SELECT p.id FROM users a JOIN posts p ON p.author_id = a.user_id WHERE a.deleted_at IS NULL AND a.account_state = 'active' AND to_tsvector('iihub_simple', coalesce(a.full_name, '')) @@ to_tsquery('iihub_simple', 'José:*') AND p.status = 'published' AND p.deleted_at IS NULL ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
),
t AS (
  SELECT p.id, p.title, p.published_at,
         round((ts_rank_cd(p.search_tsv || setweight(to_tsvector('iihub_simple', coalesce(a.full_name, '')), 'C'), to_tsquery('iihub_english', 'José:*')) * 1.0 + similarity(lower(f_unaccent(coalesce(p.title, ''))), lower(f_unaccent('José'))) * 0.5) * 1000)::int AS rank_bucket
  FROM candidates c
  JOIN posts p ON p.id = c.id
  JOIN users a ON a.user_id = p.author_id
  WHERE p.status = 'published' AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND a.account_state = 'active'
    AND (p.audience = 'public' OR (p.audience = 'institution' AND p.account_id = '20000000-0000-4000-8000-000000000001'::uuid))
)
SELECT * FROM t ORDER BY t.rank_bucket DESC, t.published_at DESC, t.id DESC LIMIT 21;

EXPLAIN (ANALYZE, BUFFERS)
WITH candidates AS MATERIALIZED (
  (SELECT p.id FROM posts p WHERE p.status = 'published' AND p.deleted_at IS NULL AND p.search_tsv @@ to_tsquery('iihub_english', 'buil:*') ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
  UNION
  (SELECT p.id FROM posts p WHERE p.status = 'published' AND p.deleted_at IS NULL AND lower(f_unaccent(p.title)) LIKE lower(f_unaccent('%buil%')) ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
  UNION
  (SELECT p.id FROM users a JOIN posts p ON p.author_id = a.user_id WHERE a.deleted_at IS NULL AND a.account_state = 'active' AND to_tsvector('iihub_simple', coalesce(a.full_name, '')) @@ to_tsquery('iihub_simple', 'buil:*') AND p.status = 'published' AND p.deleted_at IS NULL ORDER BY p.published_at DESC, p.id DESC LIMIT 1000)
),
t AS (
  SELECT p.id, p.title, p.published_at,
         round((ts_rank_cd(p.search_tsv || setweight(to_tsvector('iihub_simple', coalesce(a.full_name, '')), 'C'), to_tsquery('iihub_english', 'buil:*')) * 1.0 + similarity(lower(f_unaccent(coalesce(p.title, ''))), lower(f_unaccent('buil'))) * 0.5) * 1000)::int AS rank_bucket
  FROM candidates c
  JOIN posts p ON p.id = c.id
  JOIN users a ON a.user_id = p.author_id
  WHERE p.status = 'published' AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND a.account_state = 'active'
    AND (p.audience = 'public' OR (p.audience = 'institution' AND p.account_id = '20000000-0000-4000-8000-000000000001'::uuid))
)
SELECT * FROM t ORDER BY t.rank_bucket DESC, t.published_at DESC, t.id DESC LIMIT 21;

-- 4. Organisations & Institutions search (COMMON: 'org', ACCENTED: 'José')
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM (
  SELECT o.id, 'organization' AS kind, o.legal_name AS name,
         CASE WHEN lower(f_unaccent(o.legal_name)) LIKE 'org%' THEN 0 ELSE 1 END AS rank,
         lower(f_unaccent(o.legal_name)) AS lname
  FROM organizations o
  WHERE o.deleted_at IS NULL AND o.status = 'approved' AND o.slug IS NOT NULL
    AND lower(f_unaccent(o.legal_name)) LIKE '%org%'
  UNION ALL
  SELECT i.institution_id, 'institution', i.name,
         CASE WHEN lower(f_unaccent(i.name)) LIKE 'org%' THEN 0 ELSE 1 END,
         lower(f_unaccent(i.name))
  FROM institutions i
  WHERE i.deleted_at IS NULL AND i.status = 'approved' AND i.slug IS NOT NULL
    AND lower(f_unaccent(i.name)) LIKE '%org%'
) t
ORDER BY t.rank, t.lname, t.id
LIMIT 21;

EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM (
  SELECT o.id, 'organization' AS kind, o.legal_name AS name,
         CASE WHEN lower(f_unaccent(o.legal_name)) LIKE lower(f_unaccent('José%')) THEN 0 ELSE 1 END AS rank,
         lower(f_unaccent(o.legal_name)) AS lname
  FROM organizations o
  WHERE o.deleted_at IS NULL AND o.status = 'approved' AND o.slug IS NOT NULL
    AND lower(f_unaccent(o.legal_name)) LIKE lower(f_unaccent('%José%'))
  UNION ALL
  SELECT i.institution_id, 'institution', i.name,
         CASE WHEN lower(f_unaccent(i.name)) LIKE lower(f_unaccent('José%')) THEN 0 ELSE 1 END,
         lower(f_unaccent(i.name))
  FROM institutions i
  WHERE i.deleted_at IS NULL AND i.status = 'approved' AND i.slug IS NOT NULL
    AND lower(f_unaccent(i.name)) LIKE lower(f_unaccent('%José%'))
) t
ORDER BY t.rank, t.lname, t.id
LIMIT 21;
