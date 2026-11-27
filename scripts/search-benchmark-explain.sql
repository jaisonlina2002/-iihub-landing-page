-- Isolated EXPLAIN (ANALYZE, BUFFERS) plans for PostgreSQL-only search queries.
-- Run against the benchmark database ONLY (never staging or production).
-- Adult principal: 00000000-0000-4000-8000-000000000001 (person1)

-- 1. Suggest (people + orgs + posts) for COMMON term ('person') as adult principal
EXPLAIN (ANALYZE, BUFFERS)
SELECT u.user_id, u.full_name, u.username, u.verification_badge
FROM users u
WHERE u.deleted_at IS NULL AND u.account_type = 'individual' AND u.account_state = 'active'
  AND u.visibility = 'public' AND u.allow_alert_matching
  AND NOT EXISTS (
    SELECT 1 FROM user_connections b
    WHERE b.status = 'blocked'
      AND ((b.requester_id = '00000000-0000-4000-8000-000000000001'::uuid AND b.addressee_id = u.user_id)
        OR (b.addressee_id = '00000000-0000-4000-8000-000000000001'::uuid AND b.requester_id = u.user_id))
  )
  AND (lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent('%person%')) OR lower(u.username) LIKE '%person%')
ORDER BY lower(f_unaccent(u.full_name)) ASC, u.user_id ASC
LIMIT 4;

-- 2. People search (COMMON: 'person', no filters) as adult principal
EXPLAIN (ANALYZE, BUFFERS)
SELECT u.user_id, u.full_name, u.username, u.verification_badge
FROM users u
WHERE u.deleted_at IS NULL AND u.account_type = 'individual' AND u.account_state = 'active'
  AND u.visibility = 'public' AND u.allow_alert_matching
  AND NOT EXISTS (
    SELECT 1 FROM user_connections b
    WHERE b.status = 'blocked'
      AND ((b.requester_id = '00000000-0000-4000-8000-000000000001'::uuid AND b.addressee_id = u.user_id)
        OR (b.addressee_id = '00000000-0000-4000-8000-000000000001'::uuid AND b.requester_id = u.user_id))
  )
  AND (lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent('%person%')) OR lower(u.username) LIKE '%person%')
ORDER BY lower(f_unaccent(u.full_name)) ASC, u.user_id ASC
LIMIT 21;

-- 3. People search WITH filters (school + org + city, accented 'José') as adult principal
EXPLAIN (ANALYZE, BUFFERS)
SELECT u.user_id, u.full_name, u.username, u.verification_badge
FROM users u
WHERE u.deleted_at IS NULL AND u.account_type = 'individual' AND u.account_state = 'active'
  AND u.visibility = 'public' AND u.allow_alert_matching
  AND lower(f_unaccent(u.location)) LIKE lower(f_unaccent('%Bengaluru%'))
  AND EXISTS (SELECT 1 FROM user_education e WHERE e.user_id = u.user_id AND e.review_state = 'active' AND lower(f_unaccent(e.institution_name)) LIKE lower(f_unaccent('%Institution 1%')))
  AND EXISTS (SELECT 1 FROM user_employment m WHERE m.user_id = u.user_id AND m.review_state = 'active' AND lower(f_unaccent(m.organisation_name)) LIKE lower(f_unaccent('%Org 1%')))
  AND (lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent('%José%')) OR lower(u.username) LIKE '%jose%')
ORDER BY lower(f_unaccent(u.full_name)) ASC, u.user_id ASC
LIMIT 21;

-- 4. People search (RARE: 'person99999', PREFIX: 'buil')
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
  AND (lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent('%buil%')) OR lower(u.username) LIKE '%buil%')
ORDER BY lower(f_unaccent(u.full_name)) ASC, u.user_id ASC
LIMIT 21;

-- 5. Posts search (COMMON: 'benchmark:*', RARE: '999999:*', ACCENTED: 'josé:*', PREFIX: 'buil:*')
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.title, p.published_at,
       ts_rank_cd(p.search_tsv || setweight(to_tsvector('iihub_simple', coalesce(a.full_name, '')), 'C'), to_tsquery('iihub_english', 'benchmark:*')) AS rank
FROM posts p
JOIN users a ON a.user_id = p.author_id
WHERE p.status = 'published' AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND a.account_state = 'active'
  AND (p.audience = 'public' OR (p.audience = 'institution' AND p.account_id = '20000000-0000-4000-8000-000000000001'::uuid))
  AND (p.search_tsv @@ to_tsquery('iihub_english', 'benchmark:*') OR to_tsvector('iihub_simple', coalesce(a.full_name, '')) @@ to_tsquery('iihub_simple', 'benchmark:*'))
ORDER BY rank DESC, p.published_at DESC, p.id DESC
LIMIT 21;

EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.title, p.published_at,
       ts_rank_cd(p.search_tsv || setweight(to_tsvector('iihub_simple', coalesce(a.full_name, '')), 'C'), to_tsquery('iihub_english', '999999:*')) AS rank
FROM posts p
JOIN users a ON a.user_id = p.author_id
WHERE p.status = 'published' AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND a.account_state = 'active'
  AND (p.audience = 'public' OR (p.audience = 'institution' AND p.account_id = '20000000-0000-4000-8000-000000000001'::uuid))
  AND (p.search_tsv @@ to_tsquery('iihub_english', '999999:*') OR to_tsvector('iihub_simple', coalesce(a.full_name, '')) @@ to_tsquery('iihub_simple', '999999:*'))
ORDER BY rank DESC, p.published_at DESC, p.id DESC
LIMIT 21;

EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.title, p.published_at,
       ts_rank_cd(p.search_tsv || setweight(to_tsvector('iihub_simple', coalesce(a.full_name, '')), 'C'), to_tsquery('iihub_english', 'José:*')) AS rank
FROM posts p
JOIN users a ON a.user_id = p.author_id
WHERE p.status = 'published' AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND a.account_state = 'active'
  AND (p.audience = 'public' OR (p.audience = 'institution' AND p.account_id = '20000000-0000-4000-8000-000000000001'::uuid))
  AND (p.search_tsv @@ to_tsquery('iihub_english', 'José:*') OR to_tsvector('iihub_simple', coalesce(a.full_name, '')) @@ to_tsquery('iihub_simple', 'José:*'))
ORDER BY rank DESC, p.published_at DESC, p.id DESC
LIMIT 21;

EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.title, p.published_at,
       ts_rank_cd(p.search_tsv || setweight(to_tsvector('iihub_simple', coalesce(a.full_name, '')), 'C'), to_tsquery('iihub_english', 'buil:*')) AS rank
FROM posts p
JOIN users a ON a.user_id = p.author_id
WHERE p.status = 'published' AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND a.account_state = 'active'
  AND (p.audience = 'public' OR (p.audience = 'institution' AND p.account_id = '20000000-0000-4000-8000-000000000001'::uuid))
  AND (p.search_tsv @@ to_tsquery('iihub_english', 'buil:*') OR to_tsvector('iihub_simple', coalesce(a.full_name, '')) @@ to_tsquery('iihub_simple', 'buil:*'))
ORDER BY rank DESC, p.published_at DESC, p.id DESC
LIMIT 21;

-- 6. Organisations & Institutions search (COMMON: 'org', RARE: 'org4999', ACCENTED: 'José', PREFIX: 'buil')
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
