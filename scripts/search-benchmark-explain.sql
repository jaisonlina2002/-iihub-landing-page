-- Isolated EXPLAIN (ANALYZE, BUFFERS) plans for PostgreSQL-only search queries.
-- Run against the benchmark database ONLY (never staging or production).

-- 1. People search (common term: person)
EXPLAIN (ANALYZE, BUFFERS)
SELECT u.user_id, u.full_name, u.username, u.verification_badge
FROM users u
WHERE u.deleted_at IS NULL
  AND u.account_type = 'individual'
  AND u.account_state = 'active'
  AND u.visibility = 'public'
  AND u.allow_alert_matching
  AND (lower(f_unaccent(u.full_name)) LIKE lower(f_unaccent('%person%')) OR lower(u.username) LIKE '%person%')
ORDER BY lower(f_unaccent(u.full_name)) ASC, u.user_id ASC
LIMIT 16;

-- 2. Posts search (COMMON term: benchmark:*)
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.title, p.published_at,
       ts_rank_cd(
         p.search_tsv || setweight(to_tsvector('iihub_simple', coalesce(a.full_name, '')), 'C'),
         to_tsquery('iihub_english', 'benchmark:*')
       ) AS rank
FROM posts p
JOIN users a ON a.user_id = p.author_id
WHERE p.status = 'published'
  AND p.deleted_at IS NULL
  AND a.deleted_at IS NULL
  AND a.account_state = 'active'
  AND p.audience = 'public'
  AND (
    p.search_tsv @@ to_tsquery('iihub_english', 'benchmark:*')
    OR to_tsvector('iihub_simple', coalesce(a.full_name, '')) @@ to_tsquery('iihub_simple', 'benchmark:*')
  )
ORDER BY rank DESC, p.published_at DESC, p.id DESC
LIMIT 16;

-- 3. Posts search (RARE term: 999999:*)
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.title, p.published_at,
       ts_rank_cd(
         p.search_tsv || setweight(to_tsvector('iihub_simple', coalesce(a.full_name, '')), 'C'),
         to_tsquery('iihub_english', '999999:*')
       ) AS rank
FROM posts p
JOIN users a ON a.user_id = p.author_id
WHERE p.status = 'published'
  AND p.deleted_at IS NULL
  AND a.deleted_at IS NULL
  AND a.account_state = 'active'
  AND p.audience = 'public'
  AND (
    p.search_tsv @@ to_tsquery('iihub_english', '999999:*')
    OR to_tsvector('iihub_simple', coalesce(a.full_name, '')) @@ to_tsquery('iihub_simple', '999999:*')
  )
ORDER BY rank DESC, p.published_at DESC, p.id DESC
LIMIT 16;

-- 4. Organisations & Institutions search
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
LIMIT 16;
