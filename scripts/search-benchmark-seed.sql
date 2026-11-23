-- Search benchmark seed. Separate DB only. Do not run on staging/production.
-- Creates 100k people, 10k orgs, 1M posts.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 10k organizations
INSERT INTO organizations (id, legal_name, domain, org_type, status, verified, city, slug, created_at, updated_at)
SELECT
  gen_random_uuid(),
  'Org ' || gs::text,
  'org' || gs::text || '.example.test',
  'startup',
  'approved',
  (gs % 10 = 0),
  CASE WHEN gs % 5 = 0 THEN 'Chennai' WHEN gs % 5 = 1 THEN 'Bengaluru' WHEN gs % 5 = 2 THEN 'Mumbai' WHEN gs % 5 = 3 THEN 'Delhi' ELSE 'Pune' END,
  'org-' || gs::text,
  now() - ((gs % 365) || ' days')::interval,
  now() - ((gs % 365) || ' days')::interval
FROM generate_series(1, 10000) gs
ON CONFLICT DO NOTHING;

-- 100k people
INSERT INTO users (
  user_id, full_name, first_name, last_name, email, auth_provider, account_role, verification_badge,
  account_state, created_at, updated_at, email_verified, account_type, consent_at, username, location, skills, visibility, deleted_at, date_of_birth
)
SELECT
  gen_random_uuid(),
  'Person ' || gs::text,
  'Person',
  gs::text,
  'person' || gs::text || '@example.test',
  'email',
  ARRAY['student']::text[],
  (gs % 20 = 0),
  'active',
  now() - ((gs % 365) || ' days')::interval,
  now() - ((gs % 365) || ' days')::interval,
  true,
  'individual',
  now() - ((gs % 365) || ' days')::interval,
  'person' || gs::text,
  CASE WHEN gs % 5 = 0 THEN 'Chennai' WHEN gs % 5 = 1 THEN 'Bengaluru' WHEN gs % 5 = 2 THEN 'Mumbai' WHEN gs % 5 = 3 THEN 'Delhi' ELSE 'Pune' END,
  ARRAY['python','search']::text[],
  CASE WHEN gs % 50 = 0 THEN 'private' ELSE 'public' END,
  NULL,
  CASE WHEN gs % 100 = 0 THEN date '2012-01-01' ELSE date '1995-01-01' END
FROM generate_series(1, 100000) gs
ON CONFLICT DO NOTHING;

-- 1M posts distributed across users
INSERT INTO posts (id, account_type, account_id, author_id, post_type, status, title, body, details, published_at, created_at, updated_at, version)
SELECT
  gen_random_uuid(),
  'individual',
  u.user_id,
  u.user_id,
  'hackathon',
  'published',
  'Benchmark post ' || gs::text,
  'This is benchmark content number ' || gs::text || ' about search indexing and discovery.',
  '{}'::jsonb,
  now() - ((gs % 365) || ' days')::interval,
  now() - ((gs % 365) || ' days')::interval,
  now() - ((gs % 365) || ' days')::interval,
  1
FROM generate_series(1, 1000000) gs
JOIN users u ON u.username = 'person' || (((gs - 1) % 100000) + 1)::text
ON CONFLICT DO NOTHING;

ANALYZE users;
ANALYZE posts;
ANALYZE organizations;
COMMIT;